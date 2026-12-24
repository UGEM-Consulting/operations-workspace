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
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('Company accounts at other MCs (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, lakeside: string;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const base = (row: number, name: string, extra: Row = {}): Row => ({ row, firstName: name, lastName: 'Fictional', mc: 'Northwind Freight', team: 'Red team', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra });
  const check = async (rows: Row[]) => (await agents.manager.post('/api/dispatch/existing/check').set(headers).send({ rows }).expect(201)).body;
  const add = async (rows: Row[], sourceName?: string) => (await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows, sourceName }).expect(201)).body;
  const addOne = async (name: string, extra: Row = {}) => { const body = await add([base(2, name, extra)]); expect(body.left).toEqual([]); return body.members[0].id as string; };
  const profile = async (id: string) => (await agents.manager.get(`/api/dispatch/members/${id}`).set(headers).expect(200)).body;
  const account = (body: Row) => agents.it.post('/api/company-accounts').set(headers).send(body);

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
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events CASCADE');
    await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ('DAT', 'DAT account not recorded', 'dat account not recorded', true), ('TRUCKSTOP', 'Truckstop account not recorded', 'truckstop account not recorded', true) ON CONFLICT DO NOTHING`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `accounts.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    }
    const [mc] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight') RETURNING id`);
    [{ id: lakeside }] = await db.query(`INSERT INTO mcs (name,"nameKey","archivedAt") VALUES ('Lakeside Carriers','lakeside carriers', now()) RETURNING id`);
    await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1)`, [mc.id]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users, list_events CASCADE'); await db.destroy(); } });

  it('lets IT and administrators record accounts at other companies, one owner for each open email', async () => {
    const riley = await addOne('Riley', { companyEmail: 'riley@example.test' }), sky = await addOne('Sky');
    await agents.manager.post('/api/company-accounts').set(headers).send({ memberId: riley, mcId: lakeside, companyEmail: 'ryan@example.test' }).expect(403);
    await account({ memberId: riley, mcId: lakeside }).expect(400);
    await account({ memberId: riley, mcId: lakeside, companyName: 'Other' }).expect(400);
    await account({ memberId: sky, mcId: lakeside, companyEmail: 'riley@example.test' }).expect(409);
    await account({ memberId: riley, mcId: lakeside, companyEmail: 'ryan@realcompany.com' }).expect(400);
    const added = (await account({ memberId: riley, mcId: lakeside, nameUsed: 'Ryan Sands', companyEmail: 'Ryan@example.test', ringCentralNumber: '+1 469 555 0131', ringCentralExtension: '214' }).expect(201)).body;
    await account({ memberId: sky, companyName: 'YouPro', companyEmail: 'ryan@example.test' }).expect(409);
    // Edit recorded details refuses it for someone else too: one person, one record.
    const { version } = await profile(sky);
    await agents.manager.patch(`/api/dispatch/members/${sky}/existing`).set(headers).send({ version, companyEmail: 'ryan@example.test' }).expect(409);
    // And the main company email of someone added by hand (the already-here check once skipped people with no application).
    await agents.manager.patch(`/api/dispatch/members/${sky}/existing`).set(headers).send({ version, companyEmail: 'riley@example.test' }).expect(409);
    const page = await profile(riley);
    expect(page.companyAccounts).toEqual([expect.objectContaining({ id: added.id, mc: 'Lakeside Carriers', mcArchived: true, nameUsed: 'Ryan Sands', companyEmail: 'ryan@example.test', status: 'ACTIVE', keptFor: [] })]);
    const change = (body: Row) => agents.it.patch(`/api/company-accounts/${added.id}`).set(headers).send(body);
    await change({ version: 1, status: 'CLOSED', closedOn: '2099-01-01' }).expect(400);
    await change({ version: 1, status: 'KEPT_FOR_LOAD_BOARDS' }).expect(200);
    await change({ version: 2, status: 'CLOSED', closedOn: usDay('latest') }).expect(200);
    // Closed, its email is free again, once IT confirmed it's Sky's now (section 44).
    expect((await account({ memberId: sky, companyName: 'YouPro', companyEmail: 'ryan@example.test' }).expect(409)).body.reason).toBe('PREVIOUS_OWNER');
    await account({ memberId: sky, companyName: 'YouPro', companyEmail: 'ryan@example.test', previousOwnerConfirmed: true }).expect(201);
    const events = await db.query(`SELECT event, metadata FROM dispatch_events WHERE event LIKE 'COMPANY_ACCOUNT_%' ORDER BY "createdAt"`);
    expect(events.map((row: Row) => [row.event, row.metadata])).toEqual([
      ['COMPANY_ACCOUNT_ADDED', { status: 'ACTIVE', fields: ['nameUsed', 'companyEmail', 'ringCentralNumber', 'ringCentralExtension'], from: 'form' }],
      ['COMPANY_ACCOUNT_CHANGED', { accountId: expect.any(String), fields: [], status: 'KEPT_FOR_LOAD_BOARDS' }], ['COMPANY_ACCOUNT_CHANGED', { accountId: expect.any(String), fields: [], status: 'CLOSED' }],
      ['COMPANY_ACCOUNT_ADDED', { status: 'ACTIVE', fields: ['companyEmail'], from: 'form' }]]);
    expect(JSON.stringify(events)).not.toContain('@');
  });

  it('records what they were at the other company from the row, an updater too', async () => {
    const sam = await addOne('Sam', { companyEmail: 'sam@example.test' });
    // An updater has no MC of their own, but a row about someone here now names the company where the account is.
    const row = base(2, 'Sam', { mc: 'Lakeside Carriers', team: '', jobTitle: '', position: 'Updater', companyEmail: 'sam.lakeside@example.test' });
    expect((await check([row])).rows[0]).toMatchObject({ status: 'ALREADY', match: { id: sam, options: expect.arrayContaining(['ACCOUNT']) } });
    await add([{ ...row, alreadyAction: 'ACCOUNT' }], 'lakeside.csv');
    expect((await profile(sam)).companyAccounts).toEqual([expect.objectContaining({ mc: 'Lakeside Carriers', position: 'UPDATER', companyEmail: 'sam.lakeside@example.test' })]);
  });

  it('records a row from another company as an account of someone already here, not a second record', async () => {
    const riley = await addOne('Riley', { companyEmail: 'riley@example.test' });
    const row = base(2, 'Ryan', { lastName: 'Sands', mc: 'Lakeside Carriers', team: '', position: 'Dispatcher', personalEmail: 'riley.home@example.test', companyEmail: 'ryan@example.test', ringCentralNumber: '+1 469 555 0131', datEmail: 'ryan@example.test' });
    const checked = (await check([row])).rows[0];
    expect(checked).toMatchObject({ status: 'ALREADY', match: { id: riley, options: expect.arrayContaining(['ACCOUNT']), account: { mc: 'Lakeside Carriers', adds: ['company email', 'RingCentral number', 'other name', 'DAT seat'] } } });
    const done = await add([{ ...row, alreadyAction: 'ACCOUNT' }], 'lakeside.csv');
    expect(done).toMatchObject({ added: 0, accounts: 1, left: [] });
    const page = await profile(riley);
    expect(page.companyAccounts).toEqual([expect.objectContaining({ mc: 'Lakeside Carriers', position: 'DISPATCHER', nameUsed: 'Ryan Sands', companyEmail: 'ryan@example.test', sourceName: 'lakeside.csv', keptFor: ['DAT account not recorded'] })]);
    expect(page.otherNames).toEqual([expect.objectContaining({ name: 'Ryan Sands', mc: 'Lakeside Carriers' })]);
    expect(page.loadBoardSeats).toEqual([expect.objectContaining({ signInEmail: 'ryan@example.test', status: 'ACTIVE' })]);
    expect(page.existing.companyEmail).toBe('riley@example.test');
    // The same file again: matched by that account's email, and nothing more to add there.
    const again = (await check([row])).rows[0];
    expect(again.status).toBe('ALREADY');
    expect(again.match.options).not.toContain('ACCOUNT');
    // Search finds them by it.
    const found = (await agents.manager.get('/api/dispatch/members?page=1&status=ALL&search=ryan@example').set(headers).expect(200)).body;
    expect(found.items.map((item: Row) => [item.id, item.matched])).toEqual([[riley, { label: 'Company email at Lakeside Carriers', value: 'ryan@example.test' }]]);
  });

  it('lists accounts at other companies on IT’s removal, and reopens Google Workspace for one IT wasn’t told about', async () => {
    const riley = await addOne('Riley');
    await account({ memberId: riley, mcId: lakeside, companyEmail: 'ryan@example.test' }).expect(201);
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id, profile FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    expect(removal.profile.companyAccounts).toEqual([expect.objectContaining({ company: 'Lakeside Carriers', companyEmail: 'ryan@example.test' })]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'GOOGLE_WORKSPACE'`, [removal.id]);
    await account({ memberId: riley, companyName: 'YouPro', companyEmail: 'ryan.yp@example.test' }).expect(201);
    const [after] = await db.query(`SELECT r.profile, t.status FROM it_removal_requests r JOIN it_removal_tasks t ON t."requestId" = r.id AND t.key = 'GOOGLE_WORKSPACE' WHERE r.id = $1`, [removal.id]);
    expect(after.status).toBe('PENDING');
    expect(after.profile.companyAccounts.map((item: Row) => item.company)).toEqual(['Lakeside Carriers', 'YouPro']);
  });

  it('keeps a note on an account with who wrote it, and records only that it changed (section 36)', async () => {
    const riley = await addOne('Riley');
    const note = 'Used only to sign in to YouPro DAT for Lakeside loads.';
    const added = (await account({ memberId: riley, mcId: lakeside, companyEmail: 'ryan@example.test', note: `  ${note}  ` }).expect(201)).body;
    const shown = async () => (await profile(riley)).companyAccounts.find((item: Row) => item.id === added.id);
    expect(await shown()).toMatchObject({ note, noteBy: expect.any(String), noteAt: expect.any(String) });
    await account({ memberId: riley, mcId: lakeside, companyName: undefined, ringCentralNumber: '+1 469 555 0177', note: 'x'.repeat(501) }).expect(400);
    // The same note again changes nothing; '' clears it.
    const change = (body: Row) => agents.it.patch(`/api/company-accounts/${added.id}`).set(headers).send(body);
    expect((await change({ version: added.version, note }).expect(200)).body.version).toBe(added.version);
    expect((await change({ version: added.version, note: '' }).expect(200)).body.version).toBe(added.version + 1);
    expect(await shown()).toMatchObject({ note: null, noteBy: null, noteAt: null });
    const events = await db.query(`SELECT event, metadata FROM dispatch_events WHERE "memberId" = $1 AND event LIKE 'COMPANY_ACCOUNT_%' ORDER BY "createdAt"`, [riley]);
    expect(events.map((row: { event: string; metadata: { fields: string[] } }) => [row.event, row.metadata.fields])).toEqual([['COMPANY_ACCOUNT_ADDED', ['companyEmail', 'note']], ['COMPANY_ACCOUNT_CHANGED', ['note']]]);
    expect(JSON.stringify(events)).not.toContain('YouPro');
    // A closed account is kept as history: its note still changes, nothing else does.
    const closed = (await change({ version: added.version + 1, status: 'CLOSED', closedOn: usDay('latest') }).expect(200)).body.version;
    await change({ version: closed, companyEmail: 'other@example.test', note }).expect(409);
    expect((await change({ version: closed, note }).expect(200)).body.version).toBe(closed + 1);
    expect(await shown()).toMatchObject({ status: 'CLOSED', note, companyEmail: 'ryan@example.test' });
    // The rollback refuses while a note is recorded.
    const runner = db.createQueryRunner();
    const { CompanyAccountNotes1793320000000: Notes } = await import('../src/database/migrations/1793320000000-CompanyAccountNotes');
    await expect(new Notes().down(runner)).rejects.toThrow('Refusing to roll back while notes on company accounts');
    await runner.release();
  });

  it('records the position held at another company, also on a closed account (section 40)', async () => {
    const riley = await addOne('Riley');
    const added = (await account({ memberId: riley, mcId: lakeside, companyEmail: 'ryan@example.test', position: 'SUPPORT' }).expect(201)).body;
    await account({ memberId: riley, mcId: lakeside, ringCentralNumber: '+1 469 555 0177', position: 'DRIVER' }).expect(400);
    const shown = async () => (await profile(riley)).companyAccounts.find((item: Row) => item.id === added.id);
    expect(await shown()).toMatchObject({ position: 'SUPPORT' });
    // The rollback refuses while a position is recorded.
    const runner = db.createQueryRunner();
    const { LeavingEmailRingCentral1793370000000: Migration } = await import('../src/database/migrations/1793370000000-LeavingEmailRingCentral');
    await expect(new Migration().down(runner)).rejects.toThrow('Refusing to roll back while email choices');
    await runner.release();
    const change = (body: Row) => agents.it.patch(`/api/company-accounts/${added.id}`).set(headers).send(body);
    const closed = (await change({ version: added.version, position: 'UPDATER', status: 'CLOSED', closedOn: usDay('latest') }).expect(200)).body.version;
    // Kept as history, but the position held there can still be corrected, or cleared.
    expect((await change({ version: closed, position: '' }).expect(200)).body.version).toBe(closed + 1);
    expect(await shown()).toMatchObject({ position: null, status: 'CLOSED' });
    const events = await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event LIKE 'COMPANY_ACCOUNT_%' ORDER BY "createdAt"`, [riley]);
    expect(events.map((row: { metadata: { fields: string[] } }) => row.metadata.fields)).toEqual([['position', 'companyEmail'], ['position'], ['position']]);
  });

  it('asks for IT’s confirmation before an open account takes an email or number someone else had (section 44)', async () => {
    const riley = await addOne('Riley'), morgan = await addOne('Morgan');
    // Riley's closed account held the number; nobody holds it now.
    await account({ memberId: riley, mcId: lakeside, ringCentralNumber: '+1 469 555 0177', status: 'CLOSED', closedOn: usDay('latest') }).expect(201);
    const refused = await account({ memberId: morgan, mcId: lakeside, ringCentralNumber: '(469) 555-0177', ringCentralExtension: '204' }).expect(409);
    expect(refused.body).toMatchObject({ reason: 'PREVIOUS_OWNER', message: expect.stringMatching(/was Riley Fictional’s.*IT confirmed it’s Morgan’s now/) });
    // A closed account is history and isn't asked about.
    await account({ memberId: morgan, mcId: lakeside, companyEmail: 'old@example.test', ringCentralNumber: '(469) 555-0177', status: 'CLOSED', closedOn: usDay('latest') }).expect(201);
    const added = (await account({ memberId: morgan, mcId: lakeside, ringCentralNumber: '(469) 555-0177', previousOwnerConfirmed: true }).expect(201)).body;
    const confirmed = await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event = 'EXISTING_UPDATED'`, [morgan]);
    expect(confirmed.map((row: { metadata: Row }) => row.metadata)).toEqual([expect.objectContaining({ previousOwnerConfirmed: ['ringCentralNumber'], accountId: added.id })]);
    expect((await profile(morgan)).timeline.entries.find((entry: { title: string; body: string | null }) => entry.title === 'Account at Lakeside Carriers added: RingCentral number' && !!entry.body)).toMatchObject({ body: expect.stringMatching(/that was someone else’s is theirs now/) });
    // One entry per account: the confirmation isn't a second one.
    expect((await profile(morgan)).timeline.entries.filter((entry: { title: string }) => entry.title.startsWith('Account at Lakeside Carriers recorded'))).toEqual([]);
    // Opened again after closing, it asks the same (section 88's staging test).
    const change = (body: Row) => agents.it.patch(`/api/company-accounts/${added.id}`).set(headers).send(body);
    const { version } = (await change({ version: added.version, status: 'CLOSED', closedOn: usDay('latest') }).expect(200)).body;
    expect((await change({ version, status: 'ACTIVE' }).expect(409)).body).toMatchObject({ reason: 'PREVIOUS_OWNER' });
    await change({ version, status: 'ACTIVE', previousOwnerConfirmed: true }).expect(200);
    expect(await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event = 'COMPANY_ACCOUNT_CHANGED' AND metadata->>'status' = 'ACTIVE'`, [morgan])).toEqual([{ metadata: expect.objectContaining({ accountId: added.id, previousOwnerConfirmed: ['ringCentralNumber'] }) }]);
  });

  it('refuses a rollback while accounts at other companies are recorded', async () => {
    await account({ memberId: await addOne('Riley'), mcId: lakeside, companyEmail: 'ryan@example.test' }).expect(201);
    const runner = db.createQueryRunner();
    const { CompanyAccounts1793250000000: Migration } = await import('../src/database/migrations/1793250000000-CompanyAccounts');
    await expect(new Migration().down(runner)).rejects.toThrow('Refusing to roll back while company accounts');
    await runner.release();
  });
});
