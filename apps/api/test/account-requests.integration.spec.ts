import { usDay } from '../src/modules/safety/screening-rules';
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
import { clearTables } from './clear-tables';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it';
type Row = Record<string, unknown>;
const OFF = ['USER', 'SMS', 'INBOUND_RECORDING', 'OUTBOUND_RECORDING'];
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('IT requests about company accounts (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, northwind: string, lakeside: string, red: string;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const base = (row: number, name: string, extra: Row = {}): Row => ({ row, firstName: name, lastName: 'Fictional', mc: 'Lakeside Carriers', team: '', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra });
  const addOne = async (name: string, extra: Row = {}) => (await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows: [base(2, name, extra)] }).expect(201)).body.members[0].id as string;
  const profile = async (id: string) => (await agents.manager.get(`/api/dispatch/members/${id}`).set(headers).expect(200)).body;
  const detail = async (id: string) => (await agents.it.get(`/api/it/accounts/${id}`).set(headers).expect(200)).body;
  async function finish(id: string, record?: Row) {
    let page = await detail(id);
    if (record) page = (await agents.it.patch(`/api/it/accounts/${id}/contact`).set(headers).send({ version: page.request.version, ...record }).expect(200)).body;
    for (const task of page.tasks) page = (await agents.it.patch(`/api/it/accounts/${id}/tasks/${task.key}`).set(headers).send({ version: page.request.version, status: 'COMPLETED', ...(task.key === 'CLOSE_EMAIL' ? { emailDone: 'ARCHIVED' } : task.key === 'CLOSE_NUMBER' ? { ringCentralOff: OFF } : {}) }).expect(200)).body;
    return page;
  }

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, WorkspaceModule, DispatchModule, LoadBoardsModule, CompanyAccountsModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events, it_account_requests CASCADE');
    await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ('DAT', 'DAT account not recorded', 'dat account not recorded', true), ('TRUCKSTOP', 'Truckstop account not recorded', 'truckstop account not recorded', true) ON CONFLICT DO NOTHING`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `requests.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    }
    [{ id: northwind }] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight') RETURNING id`);
    [{ id: lakeside }] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Lakeside Carriers','lakeside carriers') RETURNING id`);
    [{ id: red }] = await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1) RETURNING id`, [northwind]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users, list_events, it_account_requests CASCADE'); await db.destroy(); } });

  it('asks IT to close an account once no seat uses it, and marks it Closed when IT finishes', async () => {
    const riley = await addOne('Riley');
    const { id: accountId } = (await agents.it.post('/api/company-accounts').set(headers).send({ memberId: riley, companyName: 'YouPro', companyEmail: 'ryan@example.test' }).expect(201)).body;
    const [youpro] = (await agents.it.post('/api/lists/load-board-accounts').set(headers).send({ provider: 'DAT', name: 'YouPro DAT' }).expect(201)).body.id ? [(await db.query(`SELECT id FROM load_board_accounts WHERE name = 'YouPro DAT'`))[0].id] : [];
    const seat = (await agents.it.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: youpro, signInEmail: 'ryan@example.test', startedOn: '2025-02-01' }).expect(201)).body;
    const close = async (status: number) => { const [account] = (await profile(riley)).companyAccounts; return agents.manager.post(`/api/company-accounts/${accountId}/close`).set(headers).send({ version: account.version, emailAfter: 'FORWARD', emailAction: 'ARCHIVE', note: 'Not used since the move.' }).expect(status); };
    await agents.it.post(`/api/company-accounts/${accountId}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND' }).expect(403);
    expect((await close(409)).body.message).toMatch(/still signs in to YouPro DAT/);
    await agents.it.post(`/api/load-board-seats/${seat.id}`).set(headers).send({ version: 1, action: 'END', on: usDay('latest') }).expect(201);
    const { id } = (await close(201)).body;
    // The user's decision 2026-12-09: IT people are told (no Telegram connected here, so recorded as skipped), naming no one.
    expect(await db.query(`SELECT kind, "recipientId", "referenceId", status FROM notification_deliveries WHERE kind = 'IT_ACCOUNT_WAITING'`)).toEqual([{ kind: 'IT_ACCOUNT_WAITING', recipientId: users.it.id, referenceId: id, status: 'SKIPPED' }]);
    await close(409);
    const page = await detail(id);
    expect(page.request).toMatchObject({ kind: 'CLOSE', emailAfter: 'FORWARD', emailAction: 'ARCHIVE', emailDone: null, note: 'Not used since the move.', profile: { fromMc: 'YouPro', close: [{ label: 'Company email', value: 'ryan@example.test' }] } });
    expect(page.tasks.map((task: Row) => task.key)).toEqual(['CLOSE_EMAIL', 'SHARED_PASSWORDS']);
    expect((await profile(riley)).accountRequests).toEqual([expect.objectContaining({ id, kind: 'CLOSE', accountId })]);
    const tasks = (await agents.it.get('/api/it/tasks?accounts=1').set(headers).expect(200)).body;
    expect(tasks.items).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'CLOSE_ACCOUNT', id })]));
    expect(tasks.stats.accounts).toBe(1);
    await agents.it.patch(`/api/it/accounts/${id}/tasks/CLOSE_EMAIL`).set(headers).send({ version: page.request.version, status: 'BLOCKED' }).expect(400);
    // Closing the email records what IT did with it (section 40); only that task takes it.
    expect((await agents.it.patch(`/api/it/accounts/${id}/tasks/CLOSE_EMAIL`).set(headers).send({ version: page.request.version, status: 'COMPLETED' }).expect(400)).body.message).toMatch(/what you did with the email/);
    await agents.it.patch(`/api/it/accounts/${id}/tasks/SHARED_PASSWORDS`).set(headers).send({ version: page.request.version, status: 'COMPLETED', emailDone: 'ARCHIVED' }).expect(400);
    const done = await finish(id);
    expect(done.request).toMatchObject({ completedAt: expect.any(String), emailDone: 'ARCHIVED' });
    expect((await profile(riley)).companyAccounts[0]).toMatchObject({ status: 'CLOSED' });
    const [notice] = await db.query(`SELECT kind, "recipientId" FROM portal_notifications WHERE "accountRequestId" = $1`, [id]);
    expect(notice).toEqual({ kind: 'IT_ACCOUNT_COMPLETED', recipientId: users.manager.id });
    const listed = (await agents.manager.get('/api/notifications').set(headers).expect(200)).body.items;
    expect(listed[0]).toMatchObject({ kind: 'IT_ACCOUNT_COMPLETED', memberId: riley, displayName: 'Riley Fictional' });
  });

  it('asks IT for accounts at the new MC on a move, keeps an email a seat still uses, and swaps them when IT finishes', async () => {
    const casey = await addOne('Casey', { companyEmail: 'casey@example.test', ringCentralNumber: '+1 469 555 0131', datEmail: 'casey@example.test' });
    const move = async (extra: Row, status: number) => { const { version } = await profile(casey); return agents.manager.post(`/api/dispatch/members/${casey}/move`).set(headers).send({ version, mcId: northwind, teamId: red, startedAt: usDay('latest'), reason: 'Northwind needs help.', ...extra }).expect(status); };
    await move({ accounts: 'NEW', emailAction: 'DELETE' }, 201);
    // The email a seat still uses is kept, so the choice for closing it doesn't apply.
    const [request] = await db.query(`SELECT id, "emailAction" FROM it_account_requests WHERE "memberId" = $1`, [casey]);
    expect(request.emailAction).toBe('SUSPEND');
    const page = await detail(request.id);
    expect(page.request.profile).toMatchObject({ fromMc: 'Lakeside Carriers', toMc: 'Northwind Freight', close: [{ label: 'RingCentral number', value: '+1 469 555 0131' }],
      keep: [{ value: 'casey@example.test', reason: 'Signs in to DAT account not recorded' }] });
    expect(page.tasks.map((task: Row) => task.key)).toEqual(['NEW_EMAIL', 'NEW_NUMBER', 'CLOSE_NUMBER']);
    // Nothing changes on the record until IT finishes.
    expect((await profile(casey)).existing.companyEmail).toBe('casey@example.test');
    await agents.it.patch(`/api/it/accounts/${request.id}/tasks/NEW_EMAIL`).set(headers).send({ version: page.request.version, status: 'COMPLETED' }).expect(400);
    const done = await finish(request.id, { companyEmail: 'casey.hart@example.test', ringCentralNumber: '+1 469 555 0177' });
    expect(done.request.completedAt).not.toBeNull();
    const after = await profile(casey);
    expect(after.existing).toMatchObject({ companyEmail: 'casey.hart@example.test', ringCentralNumber: '+1 469 555 0177' });
    // The kept email and the number IT closed are separate rows, so the closed number never shows as open.
    expect(after.companyAccounts).toEqual(expect.arrayContaining([expect.objectContaining({ mc: 'Lakeside Carriers', companyEmail: 'casey@example.test', ringCentralNumber: null, status: 'KEPT_FOR_LOAD_BOARDS', keptFor: ['DAT account not recorded'] }),
      expect.objectContaining({ mc: 'Lakeside Carriers', companyEmail: null, ringCentralNumber: '+1 469 555 0131', status: 'CLOSED' })]));
    expect(after.companyAccounts).toHaveLength(2);
    // Keep the same accounts (the default) asks IT for nothing.
    const { version } = await profile(casey);
    await agents.manager.post(`/api/dispatch/members/${casey}/move`).set(headers).send({ version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Back.' }).expect(201);
    expect((await db.query(`SELECT count(*)::integer AS n FROM it_account_requests WHERE "memberId" = $1`, [casey]))[0].n).toBe(1);
  });

  it('never records an account as closed that IT wasn’t asked to close: one recorded after the move gets its own close request', async () => {
    const drew = await addOne('Drew', { ringCentralNumber: '+1 469 555 0140' });
    let { version } = await profile(drew);
    await agents.manager.post(`/api/dispatch/members/${drew}/move`).set(headers).send({ version, mcId: northwind, teamId: red, startedAt: usDay('latest'), reason: 'Northwind needs help.', accounts: 'NEW', emailAction: 'ARCHIVE' }).expect(201);
    const [move] = await db.query(`SELECT id FROM it_account_requests WHERE "memberId" = $1`, [drew]);
    expect((await detail(move.id)).tasks.map((task: Row) => task.key)).toEqual(['NEW_EMAIL', 'NEW_NUMBER', 'CLOSE_NUMBER']);
    // Their old company email is recorded only now, after IT was asked: it's on no checklist (and no email choice was asked, so Suspend).
    ({ version } = await profile(drew));
    await agents.manager.patch(`/api/dispatch/members/${drew}/existing`).set(headers).send({ version, companyEmail: 'drew@example.test' }).expect(200);
    await finish(move.id, { companyEmail: 'drew.c@example.test', ringCentralNumber: '+1 469 555 0178' });
    const accounts = (await profile(drew)).companyAccounts;
    expect(accounts).toEqual(expect.arrayContaining([
      expect.objectContaining({ mc: 'Lakeside Carriers', companyEmail: null, ringCentralNumber: '+1 469 555 0140', status: 'CLOSED' }),
      expect.objectContaining({ mc: 'Lakeside Carriers', companyEmail: 'drew@example.test', ringCentralNumber: null, status: 'ACTIVE' })]));
    const open = accounts.find((account: Row) => account.companyEmail === 'drew@example.test');
    const [close] = await db.query(`SELECT kind, "accountId", "managerId", "emailAction" FROM it_account_requests WHERE "memberId" = $1 AND "completedAt" IS NULL`, [drew]);
    expect(close).toEqual({ kind: 'CLOSE', accountId: open.id, managerId: users.manager.id, emailAction: 'SUSPEND' });
  });

  it('keeps an email recorded after the move for the load board seat that signs in with it, and asks IT to close nothing more', async () => {
    const sam = await addOne('Sam', { ringCentralNumber: '+1 469 555 0150' });
    let { version } = await profile(sam);
    await agents.manager.post(`/api/dispatch/members/${sam}/move`).set(headers).send({ version, mcId: northwind, teamId: red, startedAt: usDay('latest'), reason: 'Northwind needs help.', accounts: 'NEW' }).expect(201);
    const [move] = await db.query(`SELECT id FROM it_account_requests WHERE "memberId" = $1`, [sam]);
    ({ version } = await profile(sam));
    await agents.manager.patch(`/api/dispatch/members/${sam}/existing`).set(headers).send({ version, companyEmail: 'sam@example.test', datEmail: 'sam@example.test' }).expect(200);
    await finish(move.id, { companyEmail: 'sam.n@example.test', ringCentralNumber: '+1 469 555 0179' });
    expect((await profile(sam)).companyAccounts).toEqual(expect.arrayContaining([expect.objectContaining({ companyEmail: 'sam@example.test', status: 'KEPT_FOR_LOAD_BOARDS' }),
      expect.objectContaining({ ringCentralNumber: '+1 469 555 0150', status: 'CLOSED' })]));
    expect((await db.query(`SELECT count(*)::integer AS n FROM it_account_requests WHERE "memberId" = $1 AND kind = 'CLOSE'`, [sam]))[0].n).toBe(0);
  });

  it('counts a number IT closed as closed however it was typed since', async () => {
    const lee = await addOne('Lee', { ringCentralNumber: '+1 469 555 0160' });
    const { version } = await profile(lee);
    await agents.manager.post(`/api/dispatch/members/${lee}/move`).set(headers).send({ version, mcId: northwind, teamId: red, startedAt: usDay('latest'), reason: 'Northwind needs help.', accounts: 'NEW' }).expect(201);
    const [move] = await db.query(`SELECT id FROM it_account_requests WHERE "memberId" = $1`, [lee]);
    await db.query(`UPDATE existing_member_records SET "ringCentralNumber" = '(469) 555-0160' WHERE "memberId" = $1`, [lee]);
    await finish(move.id, { companyEmail: 'lee.n@example.test', ringCentralNumber: '+1 469 555 0180' });
    expect((await profile(lee)).companyAccounts).toEqual([expect.objectContaining({ ringCentralNumber: '(469) 555-0160', status: 'CLOSED' })]);
    expect((await db.query(`SELECT count(*)::integer AS n FROM it_account_requests WHERE "memberId" = $1 AND kind = 'CLOSE'`, [lee]))[0].n).toBe(0);
  });

  it('retires the old email and number everywhere they were kept when a move finishes, and never a different one', async () => {
    // Added by hand, then set up by IT: the manager's record and two setups hold their accounts, and an older setup another number.
    const pat = await addOne('Pat', { companyEmail: 'pat@example.test', ringCentralNumber: '(469) 555-0170' });
    const setup = (email: string | null, number: string, days: number) => db.query(`INSERT INTO it_onboarding_requests ("memberId",purpose,"managerId","requestedBy",profile,"companyEmail","assignedRingCentralPhoneNumber","completedAt","createdAt") VALUES ($1,'SUPPORT',$2,$2,'{}',$3,$4,now(),now()-make_interval(days => $5)) RETURNING id`, [pat, users.manager.id, email, number, days]);
    const [other] = await setup(null, '+1 469 555 0171', 9), [older] = await setup('pat@example.test', '469.555.0170', 5); await setup('Pat@example.test', '+1 469 555 0170', 2);
    const register = async () => new Map<string, string>((await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.accounts.map((account: Row) => [String(account.value).toLowerCase(), account.state]));
    const { version } = await profile(pat);
    await agents.manager.post(`/api/dispatch/members/${pat}/move`).set(headers).send({ version, mcId: northwind, teamId: red, startedAt: usDay('latest'), reason: 'Northwind needs help.', accounts: 'NEW', emailAction: 'ARCHIVE' }).expect(201);
    const [move] = await db.query(`SELECT id FROM it_account_requests WHERE "memberId" = $1`, [pat]);
    await finish(move.id, { companyEmail: 'pat.n@example.test', ringCentralNumber: '+1 469 555 0172' });
    let listed = await register();
    expect([...listed.keys()].sort()).toEqual(['+1 469 555 0171', '+1 469 555 0172', 'pat.n@example.test']);
    // Kept as retired on the record, never deleted.
    const [kept] = await db.query(`SELECT "companyEmail", "retiredCompanyEmail", "ringCentralNumber", "retiredRingCentralNumber", "accountsRetiredAt" IS NOT NULL AS dated FROM existing_member_records WHERE "memberId" = $1`, [pat]);
    expect(kept).toEqual({ companyEmail: null, retiredCompanyEmail: 'pat@example.test', ringCentralNumber: null, retiredRingCentralNumber: '(469) 555-0170', dated: true });
    // The older setup with the same ones too; the one with a different number is untouched.
    const row = async (id: string) => (await db.query(`SELECT "companyEmail", "assignedRingCentralPhoneNumber" AS number, "retiredCompanyEmail", "retiredRingCentralNumber", "accountsRetiredAt" IS NOT NULL AS dated FROM it_onboarding_requests WHERE id = $1`, [id]))[0];
    expect(await row(older.id)).toEqual({ companyEmail: null, number: null, retiredCompanyEmail: 'pat@example.test', retiredRingCentralNumber: '469.555.0170', dated: true });
    expect(await row(other.id)).toEqual({ companyEmail: null, number: '+1 469 555 0171', retiredCompanyEmail: null, retiredRingCentralNumber: null, dated: false });
    // A move finished before this fix left them on the record and the older setup: the register reads them as the closed account's.
    await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'PAT@example.test', "assignedRingCentralPhoneNumber" = '(469) 555 0170' WHERE id = $1`, [older.id]);
    await db.query(`UPDATE existing_member_records SET "companyEmail" = 'pat@example.test', "ringCentralNumber" = '4695550170' WHERE "memberId" = $1`, [pat]);
    listed = await register();
    expect([...listed.keys()].sort()).toEqual(['+1 469 555 0171', '+1 469 555 0172', 'pat.n@example.test']);
    expect(listed.get('pat.n@example.test')).toBe('IN_USE');
    // Given back as their main email later, it's theirs again although the closed account still names it.
    await db.query(`UPDATE it_onboarding_requests SET "companyEmail" = 'pat@example.test' WHERE "memberId" = $1 AND "companyEmail" = 'pat.n@example.test'`, [pat]);
    expect((await register()).get('pat@example.test')).toBe('IN_USE');
  });

  /** Asked to close an account at another company that has only a number. */
  const numberToClose = async () => {
    const riley = await addOne('Riley');
    const { id } = (await agents.it.post('/api/company-accounts').set(headers).send({ memberId: riley, companyName: 'YouPro', ringCentralNumber: '+1 469 555 0163' }).expect(201)).body;
    await agents.manager.post(`/api/company-accounts/${id}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND' }).expect(201);
    const [request] = await db.query(`SELECT id FROM it_account_requests WHERE "accountId" = $1`, [id]);
    // The version is read first: this suite's server isn't listening between requests, so two never overlap.
    const save = async (body: Row, status: number) => { const { version } = (await detail(request.id)).request; return (await agents.it.patch(`/api/it/accounts/${request.id}/tasks/CLOSE_NUMBER`).set(headers).send({ version, ...body }).expect(status)).body; };
    return { riley, id: request.id as string, save };
  };
  it('completes Close the number only with all four turned off, some saved now and the rest later (section 95)', async () => {
    const { riley, id, save } = await numberToClose();
    expect((await detail(id)).request.ringCentralOff).toEqual([]);
    // A page from before the ticks sends none, and is told to reload; one with some is told which are needed. Neither is kept.
    expect((await save({ status: 'COMPLETED' }, 400)).message).toBe('Reload the page, then tick each one turned off.');
    expect((await save({ status: 'COMPLETED', ringCentralOff: OFF.slice(0, 3) }, 400)).message).toBe('Tick each one turned off first: the user, SMS, and inbound and outbound call recording.');
    await save({ status: 'IN_PROGRESS', ringCentralOff: ['FAX'] }, 400);
    expect((await detail(id)).request.ringCentralOff).toEqual([]);
    const some = await save({ status: 'IN_PROGRESS', ringCentralOff: ['SMS', 'USER', 'SMS'] }, 200);
    expect(some.request).toMatchObject({ ringCentralOff: ['USER', 'SMS'], completedAt: null });
    // Notes alone keep what was ticked.
    expect((await save({ status: 'IN_PROGRESS', notes: 'Recording later.' }, 200)).request.ringCentralOff).toEqual(['USER', 'SMS']);
    // A stale page is told to reload, with a code the page reads.
    expect((await agents.it.patch(`/api/it/accounts/${id}/tasks/CLOSE_NUMBER`).set(headers).send({ version: 0, status: 'COMPLETED', ringCentralOff: OFF }).expect(409)).body.reason).toBe('RELOAD');
    const done = await save({ status: 'COMPLETED', ringCentralOff: OFF }, 200);
    expect(done.request.completedAt).not.toBeNull();
    expect((await profile(riley)).companyAccounts[0].status).toBe('CLOSED');
    // The history keeps the parts, never the number.
    const events = await db.query(`SELECT metadata FROM it_account_activity WHERE "requestId" = $1 AND event = 'TASK_UPDATED' ORDER BY "createdAt"`, [id]);
    expect(events.map((row: { metadata: Row }) => row.metadata.ringCentralOff)).toEqual(['USER,SMS', undefined, OFF.join(',')]);
    expect(JSON.stringify(events)).not.toContain('555');
  });
  it('keeps a step completed before the ticks as it is, and takes none back while it stays Completed (section 95)', async () => {
    const { id, save } = await numberToClose();
    await db.query(`INSERT INTO it_account_tasks ("requestId", key, status) VALUES ($1, 'SHARED_PASSWORDS', 'PENDING')`, [id]);
    await db.query(`UPDATE it_account_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'CLOSE_NUMBER'`, [id]);
    expect((await save({ status: 'COMPLETED', notes: 'Checked again.', ringCentralOff: [] }, 200)).request.ringCentralOff).toEqual([]);
    // Never Completed beside some of them.
    await save({ status: 'COMPLETED', ringCentralOff: ['USER'] }, 400);
    await save({ status: 'COMPLETED', ringCentralOff: OFF }, 200);
    await save({ status: 'COMPLETED', ringCentralOff: ['USER'] }, 400);
    expect((await detail(id)).request.ringCentralOff).toEqual(OFF);
    expect((await save({ status: 'IN_PROGRESS', ringCentralOff: ['USER'] }, 200)).request.ringCentralOff).toEqual(['USER']);
    // Only closing the number takes them.
    const { version } = (await detail(id)).request;
    await agents.it.patch(`/api/it/accounts/${id}/tasks/SHARED_PASSWORDS`).set(headers).send({ version, status: 'COMPLETED', ringCentralOff: OFF }).expect(400);
  });
  it('refuses to roll the ticks back while a request has one, then rolls back and forward again', async () => {
    const { id, save } = await numberToClose(), name = 'AccountRequestRingCentralOff1793990000000', names = migrationNames(db);
    await save({ status: 'IN_PROGRESS', ringCentralOff: ['USER'] }, 200);
    await undoTo(db, name);
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`UPDATE it_account_requests SET "ringCentralOff" = '{}'`);
    const previous = names[names.indexOf(name) - 1]; await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
    // A request from before the column has none recorded, and only the four known parts are taken.
    expect((await detail(id)).request.ringCentralOff).toEqual([]);
    await expect(db.query(`UPDATE it_account_requests SET "ringCentralOff" = '{FAX}'`)).rejects.toThrow('ringCentralOff');
  });

  it('refuses a rollback while account requests exist', async () => {
    const riley = await addOne('Riley');
    const { id } = (await agents.it.post('/api/company-accounts').set(headers).send({ memberId: riley, companyName: 'YouPro', companyEmail: 'ryan@example.test' }).expect(201)).body;
    await agents.manager.post(`/api/company-accounts/${id}/close`).set(headers).send({ version: 1, emailAfter: 'SUSPEND' }).expect(201);
    const runner = db.createQueryRunner();
    const { AccountRequests1793260000000: Migration } = await import('../src/database/migrations/1793260000000-AccountRequests');
    await expect(new Migration().down(runner)).rejects.toThrow('Refusing to roll back while IT requests about company accounts');
    await runner.release();
  });
});
