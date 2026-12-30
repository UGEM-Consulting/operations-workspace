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
import { RegisterSaysModule } from '../src/modules/register-says/register-says';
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
  // Lakeside's Dispatch group in the fake: who is in it, and whether it refuses the workspace.
  const group = new Set<string>(); let groupRefuses = false, groupRole = 'MEMBER';
  const inGoogle = (email: string, over: Partial<FakeUser> = {}) => google.set(email, { id: `g-${email}`, primaryEmail: email, aliases: [], orgUnitPath: '/Dispatch', suspended: false, archived: false, ...over });

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake'), send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => void (async () => {
        if (url.pathname === '/token') return send(200, { access_token: 'fake-token', expires_in: 3600 });
        const asked = decodeURIComponent(url.pathname.match(/\/groups\/dispatch%40lakeside\.example\.test\/(?:hasMember|members)\/(.+)$/i)?.[1] ?? '').toLowerCase();
        if (asked) return url.pathname.includes('hasMember') ? send(200, { isMember: group.has(asked) }) : group.has(asked) ? send(200, { email: asked, type: 'USER' }) : send(404, {});
        if (url.pathname === '/v1/groups:lookup') return send(200, { name: 'groups/lk' });
        if (url.pathname === '/v1/groups/lk/memberships:lookup') { const id = url.searchParams.get('memberKey.id') ?? ''; return group.has(id) ? send(200, { name: `groups/lk/memberships/${Buffer.from(id).toString('hex')}` }) : send(404, {}); }
        const membership = url.pathname.match(/^\/v1\/groups\/lk\/memberships\/([0-9a-f]+)$/);
        if (membership && req.method === 'GET') return send(200, { name: url.pathname.slice(4), roles: [{ name: groupRole }] });
        if (membership) { writes.push('DELETE membership'); if (groupRefuses) return send(400, {}); group.delete(Buffer.from(membership[1], 'hex').toString()); return send(200, { done: true, response: {} }); }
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
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, RegisterSaysModule, WorkspaceModule, DispatchModule, LoadBoardsModule, CompanyAccountsModule, GoogleModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.listen(0, '127.0.0.1');
  }, 60_000);
  const clear = () => clearTables(db, `TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events, google_connections CASCADE;
    DELETE FROM google_directory_users; DELETE FROM google_missed; DELETE FROM load_board_accounts WHERE NOT placeholder; UPDATE google_settings SET "checksOn" = false, "actionsOn" = false WHERE id = 1`);
  beforeEach(async () => {
    await clear(); google.clear(); group.clear(); groupRefuses = false; groupRole = 'MEMBER'; writes.length = 0; failUpdate = null; duringUpdate = null; failReads = null;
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
    expect(options.undo.notBack.otherEmails).toEqual([{ company: 'Lakeside Carriers', did: 'ARCHIVED', number: false }]);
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

  // ── Slice 2 ──
  const page = async (memberId: string) => (await agents.manager.get(`/api/dispatch/members/${memberId}`).set(headers).expect(200)).body as Row;
  const states = async (memberId: string) => (await db.query(`SELECT "companyEmail" AS email, "ringCentralNumber" AS number, status FROM member_company_accounts WHERE "memberId" = $1 ORDER BY 1 NULLS LAST, 2`, [memberId]) as Row[]).map(row => [row.email, row.number, row.status]);
  const registered = async (value: string) => (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.accounts.find((row: Row) => row.value === value) as Row | undefined;
  /** Completes what is left of a removal: every step by hand in the database but the last, which the API finishes. */
  const finish = async (id: string) => {
    await db.query(`UPDATE it_removal_requests SET "emailDone" = 'ARCHIVED', "ringCentralOff" = '{USER,SMS,INBOUND_RECORDING,OUTBOUND_RECORDING}' WHERE id = $1`, [id]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key <> 'EQUIPMENT'`, [id]);
    const last = await agents.it.patch(`/api/it/removals/${id}/tasks/EQUIPMENT`).set(headers).send({ version: await version(id), status: 'NOT_NEEDED' });
    expect([last.status, last.body.request?.completedAt !== null]).toEqual([200, true]);
  };
  const undo = async (memberId: string) => {
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    return agents.manager.post(`/api/dispatch/members/${memberId}/undo-leaving`).set(headers).send({ version: at, reason: 'Marked as left by mistake.' });
  };

  it('finishing the removal closes, keeps or leaves each account as recorded, with a number in another state on its own row', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), jordan = await person('Jordan'), blake = await person('Blake');
    const lake = await account(memberId, LAKE, { mcId: lakeside }, '+15555550101'), harbor = await account(memberId, HARBOR, { name: 'Harbor Line' }), ridge = await account(memberId, RIDGE, { name: 'Ridgeline Haulage' }, '+15555550102'),
      mesa = await account(memberId, 'desk@mesa.example.test', { name: 'Blue Mesa' }), wrong = await account(memberId, 'typo@wrong.example.test', { name: 'Wrong Freight' }, '+15555550103');
    await db.query(`UPDATE member_company_accounts SET "createdAt" = now() - interval '30 days'`);
    await seat(jordan, RIDGE, 'Northwind Truckstop'); await share(blake, memberId, 'desk@mesa.example.test');
    const id = await leave(memberId);
    expect((await press(id, lake)).status).toBe(200);
    for (const [accountId, outcome] of [[harbor, 'SUSPENDED'], [ridge, 'PASSWORD_CHANGED'], [mesa, 'PASSWORD_CHANGED'], [wrong, 'NOTHING']] as const) expect((await record(id, accountId, outcome)).status).toBe(200);
    expect((await states(memberId)).every(row => row[2] === 'ACTIVE')).toBe(true);
    await finish(id);
    expect(await states(memberId)).toEqual([[HARBOR, null, 'CLOSED'], [LAKE, '+15555550101', 'CLOSED'], ['desk@mesa.example.test', null, 'ACTIVE'], [RIDGE, null, 'KEPT_FOR_LOAD_BOARDS'], ['typo@wrong.example.test', null, 'ACTIVE'], [null, '+15555550102', 'CLOSED'], [null, '+15555550103', 'CLOSED']]);
    const body = await page(memberId), named = Object.fromEntries(body.companyAccounts.filter((row: Row) => row.companyEmail).map((row: Row) => [row.companyEmail, row.keptBy.map((keeper: Row) => [keeper.name, keeper.seats])]));
    expect(named).toEqual({ [LAKE]: [], [HARBOR]: [], [RIDGE]: [['Jordan Hart', ['Northwind Truckstop']]], 'desk@mesa.example.test': [['Blake Hart', []]], 'typo@wrong.example.test': [] });
    // Their History says what closed and when, once each, and never as an address IT changed.
    const history = body.timeline.entries.map((entry: Row) => JSON.stringify(entry)).filter((text: string) => /Lakeside Carriers closed|Harbor Line closed/.test(text));
    expect(history).toHaveLength(2);

    // The register: closed ones are Closed, the kept ones are in use for whoever needs them, and only then left open.
    expect(await registered(LAKE)).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_ELSEWHERE', closure: { id: null, by: 'Fictional it' }, holders: [{ memberId, status: 'LEFT' }] });
    expect(await registered(HARBOR)).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_ELSEWHERE' });
    expect(await registered('desk@mesa.example.test')).toMatchObject({ state: 'IN_USE', reason: 'KEPT_FOR', keptFor: [{ memberId: blake, name: 'Blake Hart' }] });
    expect(await registered(RIDGE)).toMatchObject({ state: 'IN_USE', reason: 'KEPT_FOR', keptFor: [{ memberId: jordan, name: 'Jordan Hart' }] });
    // Someone named only because it is kept for them still opens their accounts (section 99, slice 6).
    expect((await agents.it.get('/api/accounts-register/says').set(headers).expect(200)).body.says.people.map((one: Row) => one.memberId)).toEqual(expect.arrayContaining([blake, jordan]));
    // Confirm it’s off (section 87) never closes one kept for someone; once nobody needs it, it does.
    const recordClosed = (seen: string, recordOnly?: unknown) => agents.it.post('/api/accounts-register/closures').set(headers).send({ kind: 'EMAIL', value: 'desk@mesa.example.test', seen, recordOnly });
    expect((await registered('desk@mesa.example.test'))!.closing).toBeNull();
    expect((await recordClosed('0'.repeat(64)).expect(409)).body.message).toBe('IT kept desk@mesa.example.test open for Blake Hart, so it can’t be confirmed as off.');
    expect((await recordClosed('0'.repeat(64), true).expect(409)).body.message).toBe('IT kept desk@mesa.example.test open for Blake Hart, so its record can’t be closed.');
    await db.query(`UPDATE member_shared_accounts SET "endedAt" = now(), "endedHow" = 'STOPPED' WHERE "memberId" = $1`, [blake]);
    const keptOpen = await registered('desk@mesa.example.test');
    expect(keptOpen).toMatchObject({ state: 'LEFT_OPEN', reason: 'KEPT_OPEN', keptFor: [] });
    // Close the record over HTTP (section 99): only while a read says it is off, and a flag of its own.
    expect((await recordClosed(keptOpen!.closing.seen, true).expect(409)).body.message).toBe('The workspace can’t check it now. Use Confirm it’s off.');
    await recordClosed(keptOpen!.closing.seen, 'yes').expect(400);
    expect(await registered('desk@mesa.example.test')).toMatchObject({ state: 'LEFT_OPEN' });
    await recordClosed(keptOpen!.closing.seen).expect(200);
    expect(await registered('desk@mesa.example.test')).toMatchObject({ state: 'CLOSED', reason: 'CLOSED_ELSEWHERE' });
    expect((await page(memberId)).companyAccounts.find((row: Row) => row.companyEmail === 'desk@mesa.example.test').keptBy).toEqual([]);
    // Someone here has the address now: it is theirs, and the closed account says nothing.
    await account(jordan, LAKE);
    expect(await registered(LAKE)).toMatchObject({ state: 'IN_USE', reason: null, holders: [{ memberId: jordan }] });
  });

  it('a number handed over when the email closes keeps its own open row; someone who changed company never holds a closed one', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), lake = await account(memberId, LAKE, { mcId: lakeside }, '+15555550101'), jordan = await person('Jordan');
    await db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'RINGCENTRAL', '(555) 555-0101', $3)`, [jordan, memberId, users.it.id]);
    const id = await leave(memberId, { handOverTo: jordan });
    expect((await press(id, lake)).status).toBe(200);
    await finish(id);
    expect(await states(memberId)).toEqual([[LAKE, null, 'CLOSED'], [null, '+15555550101', 'ACTIVE']]);
    const riley = await person('Riley'), old = await account(riley, 'riley.old@ridgeline.example.test', { name: 'Ridgeline Haulage' });
    await db.query(`UPDATE member_company_accounts SET status = 'CLOSED', "closedAt" = now() WHERE id = $1`, [old]);
    expect(await registered('riley.old@ridgeline.example.test')).toBeUndefined();
  });

  it('Undo leaving closes what IT already closed, says so, and never closes again one opened since', async () => {
    const { id, memberId, lake, harbor } = await casey();
    await press(id, lake);
    expect((await undo(memberId)).body.message).toBeUndefined();
    expect(await states(memberId)).toEqual([[HARBOR, null, 'ACTIVE'], [LAKE, null, 'CLOSED']]);
    // IT closed it, so their History names IT, not the manager who undid the leaving.
    expect(await db.query(`SELECT "closedBy" FROM member_company_accounts WHERE id = $1`, [lake])).toEqual([{ closedBy: users.it.id }]);
    // Back, leaving again: a finished removal closed it then, IT opened it again on the page, and Undo leaves that alone.
    const again = await leave(memberId);
    expect((await detail(again)).otherEmails.map((item: Row) => item.id)).toEqual([harbor]);
    await record(again, harbor, 'ARCHIVED'); await finish(again);
    expect((await states(memberId)).map(row => row[2])).toEqual(['CLOSED', 'CLOSED']);
    const [{ version: at }] = await db.query(`SELECT version FROM member_company_accounts WHERE id = $1`, [harbor]);
    await agents.it.patch(`/api/company-accounts/${harbor}`).set(headers).send({ version: at, status: 'ACTIVE' }).expect(200);
    const options = (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body;
    expect(options.undo.notBack.otherEmails).toEqual([{ company: 'Harbor Line', did: 'ARCHIVED', number: false }]);
    expect((await undo(memberId)).body.message).toBeUndefined();
    expect(await states(memberId)).toEqual([[HARBOR, null, 'ACTIVE'], [LAKE, null, 'CLOSED']]);
  });

  it('takes them out of that company’s Dispatch group with the close when ticked, and says when Google refuses', async () => {
    await db.query(`UPDATE google_connections SET "dispatchGroup" = 'dispatch@lakeside.example.test', "groupManagePassedAt" = now(), "groupReadAt" = now()`);
    group.add(LAKE); group.add('cody.new@lakeside.example.test');
    const { id, lake, memberId } = await casey();
    expect((await checked(id)).others[0]).toMatchObject({ action: 'ARCHIVE', member: true, groupAlso: { group: 'dispatch@lakeside.example.test' } });
    expect((await checked(id, agents.gm)).others[0].groupAlso).toBeUndefined();
    const step = (body: Row) => body.tasks.find((task: Row) => task.key === 'DISPATCH_GROUP')?.status;
    const before = step(await detail(id));
    const done = await press(id, lake, { group: true });
    expect([done.status, done.body.emailDone, done.body.group]).toEqual([200, 'ARCHIVED', { done: 'REMOVED', already: false, unconfirmed: false, group: 'dispatch@lakeside.example.test', recorded: true }]);
    expect([...group]).toEqual(['cody.new@lakeside.example.test']);
    const after = await detail(id);
    expect([step(after), emailOf(after, lake).groupLeft]).toEqual([before, null]);
    // Not the main email's record: Undo leaving still finds nothing to restore for it.
    expect((await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body.undo.restore).toEqual([]);
    const [{ metadata: entry }] = await db.query(`SELECT metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'OTHER_EMAIL_GROUP'`, [id]);
    expect([entry.result, entry.key, JSON.stringify(entry).includes(LAKE)]).toEqual(['DONE', 'GOOGLE_WORKSPACE', false]);

    // Refused: the email stays closed and recorded, and its row says which group they may still be in.
    const other = await person('Morgan'), at = await account(other, 'cody.new@lakeside.example.test'), second = await leave(other);
    groupRefuses = true;
    const refused = await press(second, at, { group: true });
    expect([refused.status, refused.body.emailDone, refused.body.recorded, refused.body.group.done]).toEqual([200, 'ARCHIVED', true, null]);
    expect(emailOf(await detail(second), at)).toMatchObject({ done: { did: 'ARCHIVED' }, groupLeft: { group: 'dispatch@lakeside.example.test', unconfirmed: false } });
    expect((await checked(second)).others[0].member).toBe(true);
    // Without the tick the group is never touched.
    writes.length = 0; groupRefuses = false; inGoogle('kai@lakeside.example.test'); group.add('kai@lakeside.example.test');
    const kai = await person('Kai'), theirs = await account(kai, 'kai@lakeside.example.test');
    expect((await press(await leave(kai), theirs)).body.group).toBeUndefined();
    expect([group.has('kai@lakeside.example.test'), writes.includes('DELETE membership')]).toEqual([true, false]);
    // They manage the group: refused before Google is asked to change it, and the row still says so.
    writes.length = 0; groupRole = 'MANAGER'; inGoogle('lee@lakeside.example.test'); group.add('lee@lakeside.example.test');
    const lee = await person('Lee'), managed = await account(lee, 'lee@lakeside.example.test'), third = await leave(lee);
    expect((await press(third, managed, { group: true })).body).toMatchObject({ emailDone: 'ARCHIVED', group: { done: null, recorded: true } });
    expect([emailOf(await detail(third), managed).groupLeft?.group, writes.includes('DELETE membership')]).toEqual(['dispatch@lakeside.example.test', false]);
  });

  it('a request to close one account gets the same line and button, for its own email only', async () => {
    const riley = await person('Riley', { companyEmail: 'riley.hart@example.test' }), lake = await account(riley, LAKE), jordan = await person('Jordan');
    const { id } = (await agents.manager.post(`/api/company-accounts/${lake}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND', emailAction: 'SUSPEND' }).expect(201)).body;
    const look = async (agent = agents.it) => (await agent.get(`/api/google/checks/account/${id}`).set(headers).expect(200)).body as Row;
    const close = (body: Row = {}, agent = agents.it) => agent.post(`/api/google/actions/account/${id}/close`).set(headers).send({ version: 0, ...body });
    expect(await look()).toMatchObject({ email: LAKE, account: { mcName: 'Lakeside Carriers' }, lines: { CLOSE_EMAIL: { state: 'ACTIVE', expected: 'SUSPENDED' } }, actions: { close: { email: LAKE, action: 'SUSPEND', forward: false } } });
    expect((await look(agents.gm)).actions).toBeUndefined();
    for (const agent of [agents.manager, agents.gm, agents.safety]) expect((await close({}, agent)).status).toBe(403);
    expect((await close({ email: MAIN })).status).toBe(400);
    expect((await close({ version: 7 })).body.reason).toBe('RELOAD');
    // An open seat, also one of their own, or someone else who uses it: refused before Google is called.
    const theirs = await seat(riley, LAKE, 'Northwind Truckstop');
    expect([(await close()).body.message, (await look()).actions]).toEqual(['It still signs in to Northwind Truckstop. Move or end that seat first.', { refusal: 'It still signs in to Northwind Truckstop. Move or end that seat first.' }]);
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'ENDED' WHERE id = $1`, [theirs]);
    await share(jordan, riley, LAKE);
    expect((await close()).body.message).toBe('Jordan Hart still uses this email. Ask them first. If they don’t need it, close it by hand and record it with Update. If they do, set this task to Blocked and tell the manager.');
    await db.query(`DELETE FROM member_shared_accounts`);
    expect(writes).toEqual([]);
    const done = await close();
    expect([done.status, done.body]).toEqual([200, { email: LAKE, done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'SUSPENDED'], emailDone: 'SUSPENDED', forward: false, skipped: [], recorded: true }]);
    expect([google.get(LAKE)!.suspended, google.get(MAIN)!.suspended]).toEqual([true, false]);
    // The page completes the tasks as usual, and the account closes.
    for (const [index, body] of [{ key: 'CLOSE_EMAIL', emailDone: 'SUSPENDED' }, { key: 'SHARED_PASSWORDS' }].entries()) await agents.it.patch(`/api/it/accounts/${id}/tasks/${body.key}`).set(headers).send({ version: index, status: 'COMPLETED', ...(body.emailDone ? { emailDone: body.emailDone } : {}) }).expect(200);
    expect(await states(riley)).toEqual([[LAKE, null, 'CLOSED']]);
    expect((await close({ version: 2 })).body.message).toBe('Close the email is already done, or this request is closed. Reload to see it.');
    await agents.it.post(`/api/google/actions/account/${randomUUID()}/close`).set(headers).send({ version: 0 }).expect(404);
  });

  /** Their main email at a connected MC's own domain (the form takes only example.test in tests). */
  const mainEmail = (memberId: string, email: string) => db.query(`UPDATE existing_member_records SET "companyEmail" = $2 WHERE "memberId" = $1`, [memberId, email]);

  it('decides a hand-over number by number, so one at another company never answers for the main one (section 95)', async () => {
    const OFF = ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'], memberId = await person('Casey', { companyEmail: MAIN, ringCentralNumber: '+1 555 555 0101' }), jordan = await person('Jordan');
    // Two numbers at one company: only the one Jordan uses is kept.
    const harbor = await account(memberId, null, { name: 'Harbor Line' }, '+15555550102'); const second = await account(memberId, null, { name: 'Harbor Line' }, '+15555550103');
    // Jordan uses the Harbor Line number, typed another way.
    await db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'RINGCENTRAL', '(555) 555-0102', $3)`, [jordan, memberId, users.it.id]);
    const id = await leave(memberId, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z`, handOverTo: jordan });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE id = $1`, [id, usDay('latest')]);
    const numbers = async (body: Row) => agents.it.patch(`/api/it/removals/${id}/tasks/RINGCENTRAL`).set(headers).send({ version: await version(id), ...body });
    expect((await detail(id)).request.handedOver).toEqual({ email: false, number: false, elsewhere: [harbor] });
    // That number is corrected: Jordan uses the corrected one, so it is still handed over.
    const [{ version: at }] = await db.query(`SELECT version FROM member_company_accounts WHERE id = $1`, [harbor]);
    await agents.it.patch(`/api/company-accounts/${harbor}`).set(headers).send({ version: at, ringCentralNumber: '+1 555 555 0112' }).expect(200);
    expect((await detail(id)).request.handedOver).toEqual({ email: false, number: false, elsewhere: [harbor] });
    expect((await agents.manager.get(`/api/dispatch/members/${memberId}`).set(headers).expect(200)).body.removal.numberHandedOver).toBe(false);
    // The main number is closed, so its four ticks are asked for; before this the hand-over of another number waived them.
    expect((await numbers({ status: 'COMPLETED', ringCentralOff: ['USER'] })).body.message).toBe('Tick each one turned off first: the user, SMS, and inbound and outbound call recording.');
    // The second number there closes too, so it is recorded; the one Jordan keeps isn't asked for.
    await agents.it.patch(`/api/it/removals/${id}/numbers/${second}`).set(headers).send({ version: await version(id), ringCentralOff: OFF }).expect(200);
    expect((await numbers({ status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    expect((await numbers({ status: 'COMPLETED', notes: 'Checked.', ringCentralOff: OFF })).status).toBe(200);
    expect((await numbers({ status: 'COMPLETED', ringCentralOff: ['SMS'] })).status).toBe(400);
    // Jordan leaves first: the Harbor Line number closes too, so the step opens again and the main number's ticks stay.
    await agents.manager.post(`/api/dispatch/members/${jordan}/leave`).set(headers).send({ version: (await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [jordan]))[0].version, leftAt: usDay('latest'), reason: 'Left.' }).expect(201);
    const after = await detail(id);
    expect(after.request).toMatchObject({ ringCentralOff: OFF, handedOver: { number: false, elsewhere: [] } });
    expect(after.tasks.find((task: Row) => task.key === 'RINGCENTRAL').status).toBe('PENDING');
    // A new number at another company opens only the step; a stale page is told to reload.
    await agents.it.patch(`/api/it/removals/${id}/numbers/${harbor}`).set(headers).send({ version: await version(id), ringCentralOff: OFF }).expect(200);
    expect((await numbers({ status: 'COMPLETED', ringCentralOff: OFF })).status).toBe(200);
    await agents.it.post('/api/company-accounts').set(headers).send({ memberId, companyName: 'YouPro', ringCentralNumber: '+1 555 555 0104' }).expect(201);
    const added = await detail(id);
    expect([added.tasks.find((task: Row) => task.key === 'RINGCENTRAL').status, added.request.ringCentralOff]).toEqual(['PENDING', OFF]);
    expect((await agents.it.patch(`/api/it/removals/${id}/tasks/RINGCENTRAL`).set(headers).send({ version: 0, status: 'IN_PROGRESS' }).expect(409)).body.reason).toBe('RELOAD');
  });
  it('keeps the main number for whoever it is handed to, and forgets its ticks when that ends (section 95)', async () => {
    const memberId = await person('Casey', { ringCentralNumber: '+1 555 555 0101' }), jordan = await person('Jordan');
    await db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'RINGCENTRAL', '5555550101', $3)`, [jordan, memberId, users.it.id]);
    const id = await leave(memberId, { leftAt: `${addDays(usDay('latest'), 5)}T12:00:00.000Z`, handOverTo: jordan });
    await db.query(`UPDATE it_removal_requests SET "dueOn" = $2, "ringCentralOff" = '{USER}' WHERE id = $1`, [id, usDay('latest')]);
    expect((await agents.manager.get(`/api/dispatch/members/${memberId}`).set(headers).expect(200)).body.removal.numberHandedOver).toBe(true);
    // A typo corrected during the notice: still handed over, and Jordan's record follows.
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.patch(`/api/dispatch/members/${memberId}/existing`).set(headers).send({ version: at, ringCentralNumber: '+1 555 555 0111' }).expect(200);
    expect((await detail(id)).request).toMatchObject({ handedOver: { number: true }, profile: { ringCentralNumber: '+1 555 555 0111', shared: { handOverToId: jordan, usedBy: [{ kind: 'RINGCENTRAL', value: '+1 555 555 0111' }] } } });
    expect(await db.query(`SELECT value FROM member_shared_accounts WHERE "memberId" = $1 AND "endedAt" IS NULL`, [jordan])).toEqual([{ value: '+1 555 555 0111' }]);
    // Nothing to turn off: completed without ticks.
    await agents.it.patch(`/api/it/removals/${id}/tasks/RINGCENTRAL`).set(headers).send({ version: await version(id), status: 'COMPLETED' }).expect(200);
    await agents.manager.post(`/api/dispatch/members/${jordan}/leave`).set(headers).send({ version: (await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [jordan]))[0].version, leftAt: usDay('latest'), reason: 'Left.' }).expect(201);
    const after = await detail(id);
    expect([after.request.handedOver.number, after.request.ringCentralOff, after.tasks.find((task: Row) => task.key === 'RINGCENTRAL').status]).toEqual([false, [], 'PENDING']);
  });

  it('a corrected number takes everyone who uses it along, unless IT’s setup still holds the earlier one (section 95)', async () => {
    const uses = (memberId: string, ownerId: string) => db.query(`INSERT INTO member_shared_accounts ("memberId", "ownerMemberId", kind, value, "createdBy") VALUES ($1, $2, 'RINGCENTRAL', '(555) 555-0101', $3)`, [memberId, ownerId, users.it.id]);
    const correct = async (memberId: string, ringCentralNumber: string) => { const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
      await agents.manager.patch(`/api/dispatch/members/${memberId}/existing`).set(headers).send({ version: at, ringCentralNumber }).expect(200); };
    const values = async () => (await db.query(`SELECT d."firstName", s.value, s."handedOverAt" IS NOT NULL AS handed FROM member_shared_accounts s JOIN dispatch_members d ON d.id = s."memberId" WHERE s."endedAt" IS NULL ORDER BY 1`)).map((row: Row) => [row.firstName, row.value, row.handed]);
    const casey = await person('Casey', { ringCentralNumber: '+1 555 555 0101' }), jordan = await person('Jordan'), riley = await person('Riley');
    await uses(jordan, casey); await uses(riley, casey);
    // Their last day has come: Jordan has the number, and Riley uses it as Jordan's.
    const id = await leave(casey, { handOverTo: jordan });
    expect(await values()).toEqual([['Jordan', '(555) 555-0101', true], ['Riley', '(555) 555-0101', false]]);
    const [setup] = await db.query(`INSERT INTO it_onboarding_requests ("memberId", purpose, "managerId", "requestedBy", profile, "assignedRingCentralPhoneNumber", "completedAt") VALUES ($1, 'SUPPORT', $2, $2, '{}', '+15555550101', now()) RETURNING id`, [casey, users.manager.id]);
    // IT's setup says the earlier number is right, so the record alone changes.
    await correct(casey, '+1 555 555 0109');
    expect(await values()).toEqual([['Jordan', '(555) 555-0101', true], ['Riley', '(555) 555-0101', false]]);
    expect((await detail(id)).request).toMatchObject({ handedOver: { number: true }, profile: { ringCentralNumber: '+15555550101' } });
    // With no setup, the removal and both of them follow.
    await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [setup.id]);
    await db.query(`UPDATE existing_member_records SET "ringCentralNumber" = '+15555550101' WHERE "memberId" = $1`, [casey]);
    await correct(casey, '+1 555 555 0111');
    expect(await values()).toEqual([['Jordan', '+1 555 555 0111', true], ['Riley', '+1 555 555 0111', false]]);
    expect((await detail(id)).request).toMatchObject({ handedOver: { number: true }, profile: { ringCentralNumber: '+1 555 555 0111' } });
  });

  it('Undo leaving keeps a number that is still on, and closes one IT turned off even beside an email it kept', async () => {
    const memberId = await person('Casey', { companyEmail: MAIN }), jordan = await person('Jordan');
    const lake = await account(memberId, LAKE, { mcId: lakeside }, '+15555550101'), harbor = await account(memberId, HARBOR, { name: 'Harbor Line' }, '+15555550102');
    await db.query(`UPDATE member_company_accounts SET "createdAt" = now() - interval '30 days'`); await share(jordan, memberId, HARBOR);
    const id = await leave(memberId);
    await press(id, lake); expect((await undo(memberId)).status).toBeLessThan(300);
    expect(await states(memberId)).toEqual([[HARBOR, '+15555550102', 'ACTIVE'], [LAKE, null, 'CLOSED'], [null, '+15555550101', 'ACTIVE']]);
    // Leaving again: RingCentral is done, the Harbor Line email is kept for Jordan.
    await db.query(`DELETE FROM member_shared_accounts`); await share(jordan, memberId, HARBOR);
    const again = await leave(memberId);
    expect((await record(again, harbor, 'PASSWORD_CHANGED')).status).toBe(200);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'RINGCENTRAL'`, [again]);
    const options = (await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body;
    expect([options.undo.notBack.otherEmails, options.undo.notBack.otherNumbers]).toEqual([[], ['Harbor Line', 'Lakeside Carriers']]);
    // Had it been closed, the number is named with it.
    await db.query(`UPDATE it_removal_activity SET metadata = metadata || '{"did":"ARCHIVED"}' WHERE "requestId" = $1 AND event = 'OTHER_EMAIL_CLOSED'`, [again]);
    expect((await agents.manager.get(`/api/dispatch/members/${memberId}/bring-back`).set(headers).expect(200)).body.undo.notBack.otherEmails).toEqual([{ company: 'Harbor Line', did: 'ARCHIVED', number: true }]);
    await db.query(`UPDATE it_removal_activity SET metadata = metadata || '{"did":"PASSWORD_CHANGED"}' WHERE "requestId" = $1 AND event = 'OTHER_EMAIL_CLOSED'`, [again]);
    expect((await undo(memberId)).status).toBeLessThan(300);
    expect((await states(memberId)).filter(row => row[0] === HARBOR || row[1] === '+15555550102')).toEqual([[HARBOR, null, 'ACTIVE'], [null, '+15555550102', 'CLOSED']]);
  });

  it('a request never closes an email the person still has on another account', async () => {
    const riley = await person('Riley', { companyEmail: MAIN }), lake = await account(riley, LAKE); await mainEmail(riley, LAKE);
    const { id } = (await agents.manager.post(`/api/company-accounts/${lake}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND', emailAction: 'SUSPEND' }).expect(201)).body;
    const refused = await agents.it.post(`/api/google/actions/account/${id}/close`).set(headers).send({ version: 0 });
    expect([refused.status, refused.body.message]).toEqual([409, 'They still have this email on another account of theirs. Check with the manager before closing it by hand.']);
    expect((await agents.it.get(`/api/google/checks/account/${id}`).set(headers).expect(200)).body.actions).toEqual({ refusal: refused.body.message });
    // Their open move recorded it as the new main email.
    await mainEmail(riley, MAIN); await db.query(`INSERT INTO it_account_requests ("memberId", kind, profile, "managerId", "newCompanyEmail") VALUES ($1, 'MOVE', $2, $3, $4)`, [riley, { displayName: 'Riley Hart', fromMc: null, toMc: null, close: [], keep: [], create: [] }, users.manager.id, LAKE]);
    expect((await agents.it.post(`/api/google/actions/account/${id}/close`).set(headers).send({ version: 0 })).body.message).toBe(refused.body.message);
    // Suspended already and Delete asked: who still needs it comes first.
    await db.query(`UPDATE it_account_requests SET "emailAction" = 'DELETE' WHERE id = $1`, [id]); google.get(LAKE)!.suspended = true;
    expect((await agents.it.post(`/api/google/checks/account/${id}`).set(headers).send({}).expect(200)).body.actions).toEqual({ refusal: refused.body.message });
    expect(writes).toEqual([]);
  });

  /** A move to Lakeside with new accounts: IT closes the old main email. */
  const moved = async (name: string, companyEmail: string) => {
    const memberId = await person(name, { companyEmail: MAIN }); await mainEmail(memberId, companyEmail);
    const [team] = await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Blue team','blue team',$1) RETURNING id`, [lakeside]), [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.post(`/api/dispatch/members/${memberId}/move`).set(headers).send({ version: at, mcId: lakeside, teamId: team.id, startedAt: usDay('latest'), reason: 'Lakeside needs help.', accounts: 'NEW', emailAction: 'ARCHIVE' }).expect(201);
    return { memberId, id: (await db.query(`SELECT id FROM it_account_requests WHERE "memberId" = $1`, [memberId]))[0].id as string };
  };
  const requestVersion = async (id: string) => (await db.query(`SELECT version FROM it_account_requests WHERE id = $1`, [id]))[0].version as number;
  const closeOld = async (id: string) => agents.it.post(`/api/google/actions/account/${id}/close`).set(headers).send({ version: await requestVersion(id) });

  it('a move’s old email: closed once, a failed part tried again alone, never the address recorded as the new one', async () => {
    const { id } = await moved('Casey', LAKE);
    const offered = async () => (await agents.it.get(`/api/google/checks/account/${id}`).set(headers).expect(200)).body.actions as Row;
    expect(await offered()).toEqual({ close: { email: LAKE, action: 'ARCHIVE', forward: false } });
    // The old address recorded as the new one too: they keep it.
    await db.query(`UPDATE it_account_requests SET "newCompanyEmail" = $2 WHERE id = $1`, [id, LAKE]);
    expect((await closeOld(id)).body.message).toMatch(/^They still have this email/);
    await db.query(`UPDATE it_account_requests SET "newCompanyEmail" = 'cody.new@lakeside.example.test' WHERE id = $1`, [id]);
    expect(writes).toEqual([]);
    failUpdate = 403; expect((await closeOld(id)).status).toBe(409);
    failUpdate = null; writes.length = 0;
    expect((await closeOld(id)).body).toMatchObject({ email: LAKE, emailDone: 'ARCHIVED', recorded: true });
    expect(writes).toEqual([`PUT ${LAKE}`]);
    expect([google.get(LAKE)!.archived, google.get('cody.new@lakeside.example.test')!.archived]).toEqual([true, false]);
    // Already archived: the page says to record it, with no button.
    expect(await offered()).toEqual({ closedAlready: { state: 'ARCHIVED', forward: false } });
    await db.query(`UPDATE it_account_requests SET "emailAfter" = 'FORWARD' WHERE id = $1`, [id]);
    expect(await offered()).toEqual({ closedAlready: { state: 'ARCHIVED', forward: true } });
    google.get(LAKE)!.archived = false; await agents.it.post(`/api/google/checks/account/${id}`).set(headers).send({}).expect(200);
    expect((await offered()).close).toMatchObject({ forward: true }); expect((await closeOld(id)).body.forward).toBe(true);
  });
  it('a request says why there is no button, and leaves an alias, Delete and a changed main email alone', async () => {
    const { id, memberId } = await moved('Casey', LAKE);
    const offered = async () => (await agents.it.get(`/api/google/checks/account/${id}`).set(headers).expect(200)).body.actions as Row;
    await db.query(`UPDATE google_connections SET "actionsOn" = false`);
    expect(await offered()).toEqual({ why: 'OFF' }); expect((await closeOld(id)).body.reason).toBe('BY_HAND');
    await db.query(`UPDATE google_connections SET "actionsOn" = true`);
    await db.query(`UPDATE it_account_requests SET "emailAction" = 'DELETE' WHERE id = $1`, [id]);
    expect(await offered()).toEqual({ waiting: 'DELETE' }); expect((await closeOld(id)).body.reason).toBe('BY_HAND');
    // Suspended isn't deleted: still to delete.
    google.get(LAKE)!.suspended = true; await agents.it.post(`/api/google/checks/account/${id}`).set(headers).send({}).expect(200);
    expect(await offered()).toEqual({ waiting: 'DELETE' }); google.get(LAKE)!.suspended = false;
    await db.query(`UPDATE it_account_requests SET "emailAction" = 'ARCHIVE' WHERE id = $1`, [id]);
    google.delete(LAKE); inGoogle('desk@lakeside.example.test', { aliases: [LAKE] });
    expect((await closeOld(id)).body.reason).toBe('ALIAS');
    google.clear(); inGoogle(LAKE);
    await mainEmail(memberId, MAIN);
    expect((await closeOld(id)).body.message).toMatch(/^Their recorded email changed/);
    expect(writes).toEqual([]);
  });

  it('a request whose recorded email changed since is left to do by hand', async () => {
    const riley = await person('Riley'), lake = await account(riley, LAKE);
    const { id } = (await agents.manager.post(`/api/company-accounts/${lake}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND', emailAction: 'ARCHIVE' }).expect(201)).body;
    await changeAddress(lake, 'cody.new@example.test');
    expect((await agents.it.post(`/api/google/actions/account/${id}/close`).set(headers).send({ version: 0 })).body.message).toBe('Their recorded email changed after this was asked for. Check which one to close, then do it by hand.');
    expect(writes).toEqual([]);
  });

  it('a closed account opened again for a support on notice opens their removal, and IT is told', async () => {
    const memberId = await person('Sky'), lake = await account(memberId, 'sky.lake@example.test');
    await db.query(`UPDATE dispatch_members SET position = 'SUPPORT', "supportType" = 'SUPPORT' WHERE id = $1`, [memberId]);
    await db.query(`UPDATE member_company_accounts SET status = 'CLOSED', "closedAt" = now() WHERE id = $1`, [lake]);
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers).send({ version: at, leftAt: addDays(usDay('latest'), 5), reason: 'Resigned for a job outside logistics.' }).expect(201);
    const removals = () => db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1`, [memberId]), told = async () => (await db.query(`SELECT count(*)::integer AS n FROM notification_deliveries`))[0].n as number;
    expect(await removals()).toEqual([]);
    const before = await told();
    await agents.it.patch(`/api/company-accounts/${lake}`).set(headers).send({ version: 1, status: 'ACTIVE' }).expect(200);
    expect(await removals()).toHaveLength(1); expect(await told()).toBeGreaterThan(before);
  });

  it('a support on notice with nothing recorded gets a removal with their first account', async () => {
    const memberId = await person('Sky'), lastDay = addDays(usDay('latest'), 5);
    await db.query(`UPDATE dispatch_members SET position = 'SUPPORT', "supportType" = 'SUPPORT' WHERE id = $1`, [memberId]);
    const [{ version: at }] = await db.query(`SELECT version FROM dispatch_members WHERE id = $1`, [memberId]);
    await agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers).send({ version: at, leftAt: lastDay, reason: 'Resigned for a job outside logistics.' }).expect(201);
    const removals = () => db.query(`SELECT id, "dueOn"::text AS "dueOn", "managerId" FROM it_removal_requests WHERE "memberId" = $1`, [memberId]);
    expect(await removals()).toEqual([]);
    await agents.it.post('/api/company-accounts').set(headers).send({ memberId, mcId: lakeside, companyEmail: 'sky.lake@example.test' }).expect(201);
    const [removal, ...more] = await removals();
    expect([more, removal]).toEqual([[], expect.objectContaining({ dueOn: lastDay, managerId: users.manager.id })]);
    expect((await detail(removal.id)).otherEmails).toMatchObject([{ email: 'sky.lake@example.test' }]);
    // A second account joins that removal; someone here with no notice gets none.
    await agents.it.post('/api/company-accounts').set(headers).send({ memberId, companyName: 'Harbor Line', companyEmail: 'sky.harbor@example.test' }).expect(201);
    expect(await removals()).toHaveLength(1);
    expect((await detail(removal.id)).otherEmails).toHaveLength(2);
  });
});
