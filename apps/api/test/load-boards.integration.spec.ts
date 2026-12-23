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
import { undoTo } from './migrations';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

integration('Load board accounts and seats (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  const base = (row: number, name: string, extra: Row = {}): Row => ({ row, firstName: name, lastName: 'Fictional', mc: 'Northwind Freight', team: 'Red team', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra });
  const add = async (rows: Row[]) => (await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows }).expect(201)).body;
  const addOne = async (name: string, extra: Row = {}) => { const body = await add([base(2, name, extra)]); expect(body.left).toEqual([]); return body.members[0].id as string; };
  const account = async (name: string, provider = 'DAT') => (await agents.it.post('/api/lists/load-board-accounts').set(headers).send({ provider, name }).expect(201)).body.id as string;
  const seat = (memberId: string, accountId: string, signInEmail: string) => agents.it.post('/api/load-board-seats').set(headers).send({ memberId, accountId, signInEmail, startedOn: '2025-02-01' });
  const profile = async (id: string) => (await agents.manager.get(`/api/dispatch/members/${id}`).set(headers).expect(200)).body;
  const seatsOf = (id: string) => db.query(`SELECT s.*, a.name AS account, a.placeholder FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId" WHERE s."memberId" = $1 ORDER BY s."createdAt"`, [id]);

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, WorkspaceModule, DispatchModule, LoadBoardsModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events CASCADE');
    // TRUNCATE mcs CASCADE reaches the accounts too; the migration's two placeholders come back as it adds them.
    await db.query('DELETE FROM load_board_accounts WHERE NOT placeholder');
    await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ('DAT', 'DAT account not recorded', 'dat account not recorded', true), ('TRUCKSTOP', 'Truckstop account not recorded', 'truckstop account not recorded', true) ON CONFLICT DO NOTHING`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST]] as const) {
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `seats.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
    }
    const [mc] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight') RETURNING id`);
    await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1)`, [mc.id]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users, list_events CASCADE'); await db.query('DELETE FROM load_board_accounts WHERE NOT placeholder'); await db.destroy(); } });

  it('offers someone’s company, other companies’ and personal emails as the sign-in when adding a seat', async () => {
    const riley = await addOne('Riley', { companyEmail: 'riley@example.test', personalEmail: 'riley.home@example.test' });
    await db.query(`INSERT INTO member_company_accounts ("memberId", "companyName", "companyEmail", status, "closedAt") VALUES ($1, 'YouPro', 'Riley.YouPro@example.test', 'ACTIVE', NULL), ($1, 'OldCo', 'riley.old@example.test', 'CLOSED', now())`, [riley]);
    const expected = [{ email: 'riley@example.test', label: 'Company email' }, { email: 'riley.youpro@example.test', label: 'Company email at YouPro' }, { email: 'riley.home@example.test', label: 'Personal email' }];
    const people = (await agents.it.get('/api/load-board-seats/people').set(headers).expect(200)).body;
    expect(people.find((person: Row) => person.id === riley).seatEmails).toEqual(expected);
    expect((await profile(riley)).seatEmails).toEqual(expected);
    // Someone with no emails recorded gets an empty list, never nulls.
    const kai = await addOne('Kai', { personalEmail: '' });
    expect((await profile(kai)).seatEmails).toEqual([]);
  });

  it('lets IT and administrators keep the list, and dispatch managers read it', async () => {
    await agents.manager.post('/api/lists/load-board-accounts').set(headers).send({ provider: 'DAT', name: 'Northwind DAT' }).expect(403);
    const id = await account('Northwind DAT');
    // Names are unique within a provider, ignoring case and spacing; a Truckstop account may share a DAT account's name.
    const same = await agents.it.post('/api/lists/load-board-accounts').set(headers).send({ provider: 'DAT', name: 'northwind  dat' }).expect(409);
    expect(same.body.message).toBe('This provider already has a load board account with this name.');
    await account('Northwind DAT', 'TRUCKSTOP');
    await agents.it.post('/api/lists/load-board-accounts').set(headers).send({ provider: 'TRUCKSTOP', name: 'NORTHWIND DAT' }).expect(409);
    const { body } = await agents.manager.get('/api/lists/load-board-accounts').set(headers).expect(200);
    expect(body.items.map((item: Row) => [item.name, item.provider]).sort()).toEqual([['DAT account not recorded', 'DAT'], ['Northwind DAT', 'DAT'], ['Northwind DAT', 'TRUCKSTOP'], ['Truckstop account not recorded', 'TRUCKSTOP']]);
    // The rollback refuses while a name is used by both providers.
    const runner = db.createQueryRunner();
    const { LoadBoardNamesPerProvider1793340000000: Names } = await import('../src/database/migrations/1793340000000-LoadBoardNamesPerProvider');
    await expect(new Names().down(runner)).rejects.toThrow('Refusing to roll back while a load board account name is used by both DAT and Truckstop.');
    await runner.release();
    const [placeholder] = await db.query(`SELECT id, version FROM load_board_accounts WHERE placeholder AND provider = 'DAT'`);
    await agents.it.patch(`/api/lists/load-board-accounts/${placeholder.id}`).set(headers).send({ version: placeholder.version, name: 'Mine' }).expect(400);
    await agents.it.patch(`/api/lists/load-board-accounts/${id}`).set(headers).send({ version: 1, companyName: 'YouPro' }).expect(200);
    const [event] = await db.query(`SELECT metadata FROM list_events WHERE list = 'LOAD_BOARD_ACCOUNT' AND event = 'UPDATED'`);
    expect(event.metadata).toEqual({ fields: ['companyName'] });
  });

  it('counts seats used one way, keeps each change to a DAT account’s number, and ignores one on Truckstop (section 86)', async () => {
    const dat = await account('Northwind DAT'), truckstop = await account('Northwind Truckstop', 'TRUCKSTOP'), other = await account('Lakeside DAT');
    const member = async (firstName: string, left = false) => (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",position,"joinedAt",status,"leftAt") VALUES ($1,'Fictional','SUPPORT',now() - interval '9 days',$2,$3) RETURNING id`, [firstName, left ? 'LEFT' : 'ACTIVE', left ? new Date() : null]))[0].id as string;
    const seat = (accountId: string, memberId: string, email: string, status = 'ACTIVE') => db.query(`INSERT INTO member_load_board_seats ("memberId","accountId","signInEmail",status,"startedAt","suspendedAt","endedAt","endedHow") VALUES ($1,$2,$3,$4,now() - interval '5 days',$5,$6,$7)`,
      [memberId, accountId, email, status, status === 'SUSPENDED' ? new Date() : null, status === 'ENDED' ? new Date() : null, status === 'ENDED' ? 'ENDED' : null]);
    const [ana, ben, cam, dee, eli] = [await member('Ana'), await member('Ben'), await member('Cam', true), await member('Dee'), await member('Eli')];
    // Used on the DAT account: Ana and Ben share one sign-in, someone who left with an open seat, and a suspended seat; not the ended one.
    await seat(dat, ana, 'shared@example.test'); await seat(dat, ben, 'Shared@Example.test'); await seat(dat, cam, 'cam@example.test');
    await seat(dat, dee, 'dee@example.test', 'SUSPENDED'); await seat(dat, eli, 'eli@example.test', 'ENDED');
    // The same sign-in on another account is a seat there too.
    await seat(other, ana, 'shared@example.test'); await seat(truckstop, ana, 'ana@example.test'); await seat(truckstop, ben, 'ben@example.test');
    // Recorded on Truckstop before section 86: kept in the column, never shown or counted as over.
    await db.query(`UPDATE load_board_accounts SET "paidSeats" = 1 WHERE id = $1`, [truckstop]);
    // The seat lines' sign-ins follow the same rule as used: one entry per open seat, whoever left or is suspended, in lower case.
    const pools = (await agents.it.get('/api/lists/load-board-accounts').set(headers).expect(200)).body.items.filter((item: Row) => item.pool) as Row[];
    expect(pools.find(item => item.id === dat)!.pool).toMatchObject({ used: 3, signIns: ['cam@example.test', 'dee@example.test', 'shared@example.test', 'shared@example.test'] });
    expect(pools).toHaveLength(3);
    for (const item of pools) { const pool = item.pool as { used: number; signIns: string[] }; expect(new Set(pool.signIns).size).toBe(pool.used); }
    const register = async () => (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body;
    const save = (accountId: string, version: number, paidSeats: unknown, status: number) => agents.it.post('/api/accounts-register/paid-seats').set(headers).send({ accountId, version, paidSeats }).expect(status);
    const of = (body: { boards: Row[] }, id: string) => body.boards.find(row => row.id === id);
    let body = await register();
    expect(of(body, dat)).toMatchObject({ used: 3, paidSeats: null, billing: 'FIXED' }); expect(of(body, other)).toMatchObject({ used: 1 });
    expect(of(body, truckstop)).toMatchObject({ used: 2, paidSeats: null, billing: 'PER_SEAT' });
    expect(body.counts.overPaid).toBe(0);
    await save(dat, 1, 2, 200); await save(dat, 2, 3, 200);
    // The same number again changes nothing and adds no history.
    await save(dat, 3, 3, 200);
    expect((await register()).counts.overPaid).toBe(0);
    await save(dat, 3, 2, 200); body = await register();
    expect(of(body, dat)).toMatchObject({ used: 3, paidSeats: 2 }); expect(body.counts.overPaid).toBe(1);
    // Refused in words: out of range, and any number on a Truckstop account, which keeps the old one untouched.
    expect((await save(dat, 4, 1001, 400)).body.message).toEqual(['The number of seats must be between 0 and 1,000.']);
    expect((await save(truckstop, 1, 5, 400)).body.message).toBe('Truckstop bills per seat: there is no number of seats to record.');
    expect((await db.query(`SELECT "paidSeats", version FROM load_board_accounts WHERE id = $1`, [truckstop]))[0]).toEqual({ paidSeats: 1, version: 1 });
    // A change saved before section 86 kept no numbers: listed as a change without them.
    await db.query(`INSERT INTO list_events (list, "itemId", "actorId", event, metadata, "createdAt") VALUES ('LOAD_BOARD_ACCOUNT', $1, $2, 'UPDATED', '{"fields":["paidSeats"]}', now() - interval '3 days')`, [dat, users.it.id]);
    const page = async (agent: 'it' | 'manager', id: string) => (await agents[agent].get(`/api/lists/load-board-accounts/${id}`).set(headers).expect(200)).body;
    const { seatCount } = await page('it', dat);
    expect(seatCount).toMatchObject({ seats: 2, used: 3 });
    expect(seatCount.changes.map((change: Row) => [change.known, change.from, change.to, change.by])).toEqual([[true, 3, 2, 'Fictional it'], [true, 2, 3, 'Fictional it'], [true, null, 2, 'Fictional it'], [false, null, null, 'Fictional it']]);
    // Clearing it is a change with numbers, never read as one saved without them.
    await save(dat, 4, null, 200);
    const cleared = (await page('it', dat)).seatCount;
    expect([cleared.seats, cleared.changes[0].known, cleared.changes[0].from, cleared.changes[0].to]).toEqual([null, true, 2, null]);
    expect((await register()).counts.overPaid).toBe(0);
    // Administrators see it too; dispatch managers and the GM never do, nor anyone on a Truckstop account or a placeholder.
    const { LoadBoardsService } = await import('../src/modules/load-boards/load-boards.service');
    const as = (role: Role) => app.get(LoadBoardsService).account(dat, { role } as User);
    expect(await as(Role.SYSTEM_ADMIN)).toHaveProperty('seatCount'); expect(await as(Role.GENERAL_MANAGER)).not.toHaveProperty('seatCount');
    expect(await page('manager', dat)).not.toHaveProperty('seatCount');
    expect(await page('it', truckstop)).not.toHaveProperty('seatCount');
    const [placeholder] = await db.query(`SELECT id FROM load_board_accounts WHERE placeholder AND provider = 'DAT'`);
    expect(await page('it', placeholder.id)).not.toHaveProperty('seatCount');
    // An archived account stays in the register only while someone holds an open seat on it.
    const closed = await account('Closed DAT'); await seat(closed, eli, 'eli@example.test', 'ENDED');
    await db.query(`UPDATE load_board_accounts SET "archivedAt" = now() WHERE id = ANY($1)`, [[other, closed]]); body = await register();
    expect(of(body, other)).toMatchObject({ archived: true, used: 1 }); expect(of(body, closed)).toBeUndefined();
  });

  it('sends each account’s seats to IT and administrators for the seat lines, and to nobody else (section 86, slice 2)', async () => {
    const riley = await addOne('Riley'), sky = await addOne('Sky'), dat = await account('Northwind DAT'), other = await account('Lakeside DAT'), board = await account('Board Truckstop', 'TRUCKSTOP');
    await seat(riley, dat, 'desk@example.test').expect(201); await seat(sky, dat, 'desk@example.test').expect(201);
    const own = (await seat(riley, other, 'riley@example.test').expect(201)).body.id as string;
    await seat(sky, board, 'sky@example.test').expect(201);
    await db.query(`UPDATE load_board_accounts SET "paidSeats" = 2`);
    // Two people on one sign-in are two entries and one seat used, as the register counts it; Truckstop's old number is ignored.
    const { LoadBoardsService } = await import('../src/modules/load-boards/load-boards.service');
    const listed = async (role: Role) => (await app.get(LoadBoardsService).accounts({ role })).items as Row[];
    const boards = (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body.boards as Row[];
    for (const role of [Role.IT_SPECIALIST, Role.SYSTEM_ADMIN]) {
      const items = await listed(role), pool = (id: string) => items.find(item => item.id === id)!.pool as Row;
      expect(pool(dat)).toEqual({ billing: 'FIXED', seats: 2, used: 1, signIns: ['desk@example.test', 'desk@example.test'] });
      expect(pool(board)).toEqual({ billing: 'PER_SEAT', seats: null, used: 1, signIns: ['sky@example.test'] });
      for (const row of boards.filter(item => !item.placeholder)) expect([pool(String(row.id)).used, pool(String(row.id)).seats]).toEqual([row.used, row.paidSeats]);
      expect(items.filter(item => item.placeholder && 'pool' in item)).toEqual([]);
    }
    for (const role of [Role.DISPATCHER_MANAGER, Role.GENERAL_MANAGER]) expect((await listed(role)).filter(item => 'pool' in item)).toEqual([]);
    expect(JSON.stringify((await agents.manager.get('/api/lists/load-board-accounts').set(headers).expect(200)).body)).not.toMatch(/desk@example\.test|"pool"/);

    // A request carries only the accounts it changes and its own sign-ins, while it waits.
    const { SeatRequestsService } = await import('../src/modules/load-boards/requests');
    const requests = app.get(SeatRequestsService), as = (role: Role, id: string) => requests.detail({ role, status: UserStatus.ACTIVE } as User, id) as Promise<Row>;
    const [move] = await db.query(`INSERT INTO load_board_seat_requests ("memberId", kind, "seatId", "accountId", "signInEmail", source, status, "askedBy", "sentBy", "sentAt") VALUES ($1, 'MOVE', $2, $3, 'desk@example.test', 'MOVE', 'WAITING', $4, $4, now()) RETURNING id`, [riley, own, board, users.manager.id]);
    const from = { billing: 'FIXED', seats: 2, used: 1, signIns: ['riley@example.test'] }, to = { billing: 'PER_SEAT', seats: null, used: 1, signIns: [] };
    expect((await agents.it.get(`/api/load-board-requests/${move.id}`).set(headers).expect(200)).body.pools).toEqual({ from, to });
    expect(await as(Role.GENERAL_MANAGER, move.id)).not.toHaveProperty('pools');
    // An end whose seat already ended has nothing to free, and a request already done sends none.
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedAt" = now(), "endedHow" = 'ENDED' WHERE id = $1`, [own]);
    expect((await as(Role.IT_SPECIALIST, move.id)).pools).toEqual({ from: null, to });
    await db.query(`UPDATE load_board_seat_requests SET status = 'CANCELLED' WHERE id = $1`, [move.id]);
    expect(await as(Role.IT_SPECIALIST, move.id)).not.toHaveProperty('pools');
    // A full account still takes a seat, since the end of another may only not be recorded yet: the register then shows it over.
    await db.query(`UPDATE load_board_accounts SET "paidSeats" = 1 WHERE id = $1`, [dat]);
    await seat(await addOne('Kai'), dat, 'kai@example.test').expect(201);
    const after = (await agents.it.get('/api/accounts-register').set(headers).expect(200)).body;
    expect(after.boards.find((row: Row) => row.id === dat)).toMatchObject({ used: 2, paidSeats: 1 }); expect(after.counts.overPaid).toBe(1);
  });

  it('adds seats from the list, shows who shares a sign-in, and keeps every change as history', async () => {
    const riley = await addOne('Riley'), sky = await addOne('Sky', { personalEmail: 'sky.home@example.test' });
    const youpro = await account('YouPro DAT'), northwind = await account('Northwind DAT');
    const [placeholder] = await db.query(`SELECT id FROM load_board_accounts WHERE placeholder AND provider = 'DAT'`);
    await seat(riley, placeholder.id, 'ryan.sands@example.test').expect(400);
    await agents.manager.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: youpro, signInEmail: 'ryan.sands@example.test', startedOn: '2025-02-01' }).expect(403);
    await seat(riley, youpro, 'hunter2').expect(400);
    await seat(riley, youpro, 'ryan.sands@realcompany.com').expect(400);
    const first = (await seat(riley, youpro, 'Ryan.Sands@example.test').expect(201)).body;
    await seat(riley, youpro, 'other@example.test').expect(409);
    await seat(sky, youpro, 'ryan.sands@example.test').expect(201);
    const page = await profile(riley);
    expect(page.loadBoardSeats).toEqual([expect.objectContaining({ account: 'YouPro DAT', signInEmail: 'ryan.sands@example.test', status: 'ACTIVE', sharedWith: [{ id: sky, name: 'Sky Fictional' }] })]);
    // IT sees sign-ins on the account page; a manager sees them on each person's page only.
    const asIt = (await agents.it.get(`/api/lists/load-board-accounts/${youpro}`).set(headers).expect(200)).body;
    expect(asIt.using.map((row: Row) => [row.name, row.signInEmail, row.sharedWith, row.mcName])).toEqual([['Riley Fictional', 'ryan.sands@example.test', ['Sky Fictional'], 'Northwind Freight'], ['Sky Fictional', 'ryan.sands@example.test', ['Riley Fictional'], 'Northwind Freight']]);
    expect((await agents.manager.get(`/api/lists/load-board-accounts/${youpro}`).set(headers).expect(200)).body.using[0].signInEmail).toBeNull();
    const change = (version: number, body: Row) => agents.it.post(`/api/load-board-seats/${first.id}`).set(headers).send({ version, ...body });
    await change(1, { action: 'SUSPEND', on: '2099-01-01' }).expect(400);
    await change(1, { action: 'SUSPEND', on: '2025-01-01' }).expect(400);
    await change(1, { action: 'SUSPEND', on: usDay('latest') }).expect(201);
    await change(1, { action: 'RESUME' }).expect(409);
    await change(2, { action: 'RESUME' }).expect(201);
    const moved = (await change(3, { action: 'MOVE', accountId: northwind, signInEmail: 'riley.santos@example.test', on: usDay('latest') }).expect(201)).body;
    expect(await seatsOf(riley)).toEqual([expect.objectContaining({ account: 'YouPro DAT', status: 'ENDED', endedHow: 'MOVED' }), expect.objectContaining({ id: moved.movedTo, account: 'Northwind DAT', status: 'ACTIVE', signInEmail: 'riley.santos@example.test' })]);
    await change(4, { action: 'END', on: usDay('latest') }).expect(409);
    // Archiving waits until nobody holds a seat on it.
    await agents.it.patch(`/api/lists/load-board-accounts/${northwind}`).set(headers).send({ version: 1, archived: true }).expect(409);
    const events = await db.query(`SELECT event, metadata FROM dispatch_events WHERE event IN ('SEAT_ADDED','SEAT_CHANGED') ORDER BY "createdAt"`);
    expect(events.map((row: Row) => row.metadata)).toEqual([{ provider: 'DAT', shared: false }, { provider: 'DAT', shared: true }, { action: 'SUSPEND', provider: 'DAT', seatId: expect.any(String) }, { action: 'RESUME', provider: 'DAT', seatId: expect.any(String) }, { action: 'MOVE', provider: 'DAT', to: 'DAT', shared: false, seatId: expect.any(String) }]);
    expect(JSON.stringify(events)).not.toContain('@');
  });

  it('turns sign-ins recorded the older way into seats on “account not recorded”, and follows their changes', async () => {
    const riley = await addOne('Riley', { datEmail: 'riley.dat@example.test' });
    expect(await seatsOf(riley)).toEqual([expect.objectContaining({ account: 'DAT account not recorded', placeholder: true, signInEmail: 'riley.dat@example.test', status: 'ACTIVE' })]);
    const edit = async (body: Row) => { const { version } = await profile(riley); await agents.manager.patch(`/api/dispatch/members/${riley}/existing`).set(headers).send({ version, ...body }).expect(200); };
    await edit({ datEmail: 'riley.new@example.test' });
    expect((await seatsOf(riley)).map((row: Row) => [row.signInEmail, row.status])).toEqual([['riley.new@example.test', 'ACTIVE']]);
    await edit({ datEmail: '' });
    expect((await seatsOf(riley)).map((row: Row) => row.status)).toEqual(['ENDED']);
  });

  it('puts a sign-in on the account the file names, and asks about a name the list doesn’t know', async () => {
    const youpro = await account('YouPro DAT');
    const checked = (await agents.manager.post('/api/dispatch/existing/check').set(headers).send({ rows: [base(2, 'Riley', { datEmail: 'ryan@example.test', datAccount: 'YP DAT' }), base(3, 'Kai', { datAccount: 'YouPro DAT' })] }).expect(201)).body;
    expect(checked.rows[0].status).toBe('CHOICE');
    expect(checked.choices).toEqual([expect.objectContaining({ field: 'datAccount', text: 'YP DAT', rows: [2] })]);
    expect(checked.rows[1].problems.join(' ')).toMatch(/needs the DAT sign-in email/);
    const added = await add([base(2, 'Riley', { datEmail: 'ryan@example.test', datAccount: 'youpro dat' })]);
    expect(await seatsOf(added.members[0].id)).toEqual([expect.objectContaining({ accountId: youpro, signInEmail: 'ryan@example.test', status: 'ACTIVE' })]);
  });

  it('lists seats on IT’s removal and ends them when IT finishes', async () => {
    const riley = await addOne('Riley');
    const youpro = await account('YouPro DAT');
    await seat(riley, youpro, 'ryan.sands@example.test').expect(201);
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: usDay('latest'), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id, profile FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    expect(removal.profile.seats).toEqual([expect.objectContaining({ account: 'YouPro DAT', signInEmail: 'ryan.sands@example.test', sharedWith: [] })]);
    let detail = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    // Section 86: a seat still to record carries its account's seats, only its own sign-in among them; never for the GM.
    expect(detail.seats).toEqual([expect.objectContaining({ account: 'YouPro DAT', record: 'ENDED', done: null, pool: { billing: 'FIXED', seats: null, used: 1, signIns: ['ryan.sands@example.test'] } })]);
    const { ItService } = await import('../src/modules/it/it.service');
    const read = await app.get(ItService).getRemoval({ id: users.manager.id, role: Role.GENERAL_MANAGER, status: UserStatus.ACTIVE } as User, removal.id);
    expect(read.seats).toHaveLength(1); expect(read.seats[0]).not.toHaveProperty('pool');
    expect(detail.seatsLeft).toBe(1);
    // Section 84: Business software waits for the seat, and so does the removal's finish.
    const step = (key: string, body: Row = {}) => agents.it.patch(`/api/it/removals/${removal.id}/tasks/${key}`).set(headers).send({ version: detail.request.version, status: 'COMPLETED', ...body });
    expect((await step('BUSINESS_SOFTWARE').expect(400)).body.message).toBe('Record each load board seat first, with its button in the Business software step. Reload if you don’t see the buttons.');
    for (const task of detail.tasks.filter((item: Row) => item.key !== 'BUSINESS_SOFTWARE')) detail = (await step(String(task.key), task.optional ? { status: 'NOT_NEEDED' } : {}).expect(200)).body;
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'BUSINESS_SOFTWARE'`, [removal.id]);
    await db.query(`UPDATE it_removal_tasks SET status = 'PENDING' WHERE "requestId" = $1 AND key = 'SHARED_PASSWORDS'`, [removal.id]);
    expect((await step('SHARED_PASSWORDS').expect(400)).body.message).toMatch(/^Record each load board seat first/);
    expect((await db.query(`SELECT "completedAt" FROM it_removal_requests WHERE id = $1`, [removal.id]))[0].completedAt).toBeNull();
    // Recording it ends the seat now, as having left, with an event in their history and a row on the removal.
    const [open] = await seatsOf(riley);
    detail = (await agents.it.post(`/api/it/removals/${removal.id}/seats/${open.id}`).set(headers).send({ version: detail.request.version }).expect(200)).body;
    expect(detail.seats).toEqual([expect.objectContaining({ record: 'ENDED', done: { byName: 'Fictional it', at: expect.any(String) } })]);
    expect(detail.seats[0]).not.toHaveProperty('pool');
    expect(detail.seatsLeft).toBe(0);
    expect((await seatsOf(riley)).map((row: Row) => [row.status, row.endedHow, row.endedBy])).toEqual([['ENDED', 'LEFT', users.it.id]]);
    expect(await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event = 'SEAT_CHANGED'`, [riley])).toEqual([{ metadata: { action: 'END', left: true, seatId: open.id } }]);
    expect(await db.query(`SELECT event, metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'SEAT_RECORDED'`, [removal.id])).toEqual([{ event: 'SEAT_RECORDED', metadata: { seatId: open.id, provider: 'DAT', account: 'YouPro DAT' } }]);
    detail = (await step('SHARED_PASSWORDS').expect(200)).body;
    expect(detail.request.completedAt).not.toBeNull();
    // The finished removal keeps the list as it was, with who recorded each seat.
    expect(detail.seats).toEqual([expect.objectContaining({ status: 'ENDED', done: expect.objectContaining({ byName: 'Fictional it' }) })]);
  });

  it('leaves a sign-in someone staying shares for them, and refuses what isn’t this removal’s to record', async () => {
    const riley = await addOne('Riley'), sky = await addOne('Sky'), youpro = await account('YouPro DAT'), board = await account('Board Truckstop', 'TRUCKSTOP');
    await seat(riley, youpro, 'shared.desk@example.test').expect(201);
    await seat(sky, youpro, 'shared.desk@example.test').expect(201);
    const own = (await seat(riley, board, 'riley.board@example.test').expect(201)).body.id as string;
    const skyOwn = (await seat(sky, board, 'sky.board@example.test').expect(201)).body.id as string;
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: usDay('latest'), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    let detail = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    const shared = detail.seats.find((item: Row) => item.account === 'YouPro DAT');
    expect(shared).toMatchObject({ record: 'NONE', sharedWith: ['Sky Fictional'] });
    expect(detail.seatsLeft).toBe(1);
    const recordSeat = (id: string, body: Row = { version: detail.request.version }, agent = agents.it) => agent.post(`/api/it/removals/${removal.id}/seats/${id}`).set(headers).send(body);
    expect((await recordSeat(shared.id).expect(409)).body.message).toBe('Sky Fictional now also uses this sign-in, so leave it as it is in DAT. If you already removed the user there, add it back for Sky Fictional. Then reload: a shared seat needs nothing more here.');
    // Someone else's seat, a stale version, a manager: refused, nothing changes.
    expect((await recordSeat(skyOwn).expect(404)).body.message).toBe('This seat is no longer on the list: it was moved or ended on their page. Reload.');
    await recordSeat(own, { version: detail.request.version + 1 }).expect(409);
    await recordSeat(own, { version: detail.request.version }, agents.manager).expect(403);
    await recordSeat(own, { version: detail.request.version, password: 'x' }).expect(400);
    expect((await seatsOf(sky)).every((row: Row) => row.status === 'ACTIVE')).toBe(true);
    detail = (await recordSeat(own).expect(200)).body;
    expect((await recordSeat(own).expect(409)).body.message).toBe('This seat is already recorded.');
    // The shared one needs nothing: the removal finishes, ending Riley's seat as having left; Sky keeps theirs.
    for (const task of detail.tasks) detail = (await agents.it.patch(`/api/it/removals/${removal.id}/tasks/${task.key}`).set(headers).send({ version: detail.request.version, status: task.optional ? 'NOT_NEEDED' : 'COMPLETED' }).expect(200)).body;
    expect(detail.request.completedAt).not.toBeNull();
    expect((await seatsOf(riley)).map((row: Row) => [row.status, row.endedHow])).toEqual([['ENDED', 'LEFT'], ['ENDED', 'LEFT']]);
    expect((await seatsOf(sky)).map((row: Row) => row.status)).toEqual(['ACTIVE', 'ACTIVE']);
    expect((await recordSeat(own).expect(409)).body.message).toBe('This removal is finished and cannot be changed.');
  });

  it('waits for their last day, and never lists a seat from an earlier leaving', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const old = (await seat(riley, youpro, 'old.riley@example.test').expect(201)).body.id as string;
    // A seat that ended when they left once before (they were rehired since).
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedHow" = 'LEFT', "endedAt" = now() - interval '400 days' WHERE id = $1`, [old]);
    const open = (await seat(riley, await account('Northwind DAT'), 'riley.now@example.test').expect(201)).body.id as string;
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id, profile FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    expect(removal.profile.seats.map((item: Row) => item.id)).toEqual([open]);
    const detail = (await agents.it.get(`/api/it/removals/${removal.id}`).set(headers).expect(200)).body;
    expect(detail.seats.map((item: Row) => item.id)).toEqual([open]);
    await agents.it.post(`/api/it/removals/${removal.id}/seats/${old}`).set(headers).send({ version: detail.request.version }).expect(400);
    expect((await agents.it.post(`/api/it/removals/${removal.id}/seats/${open}`).set(headers).send({ version: detail.request.version }).expect(400)).body.message).toBe('They’re still working: record their seats from their last day.');
  });

  it('reopens Business software for a seat not yet recorded, even with a sign-in already listed', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const first = (await seat(riley, youpro, 'riley.desk@example.test').expect(201)).body.id as string;
    const { version } = await profile(riley);
    // Still working (a seat can be added during their notice); the first seat counts as recorded.
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    await db.query(`INSERT INTO it_removal_activity ("requestId", "actorId", event, metadata) VALUES ($1, $2, 'SEAT_RECORDED', $3)`, [removal.id, users.it.id, { seatId: first, provider: 'DAT', account: 'YouPro DAT' }]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'BUSINESS_SOFTWARE'`, [removal.id]);
    // The same sign-in on another account: known to the list before section 84, so it never reopened the step.
    await seat(riley, await account('Board Truckstop', 'TRUCKSTOP'), 'riley.desk@example.test').expect(201);
    const [task] = await db.query(`SELECT status FROM it_removal_tasks WHERE "requestId" = $1 AND key = 'BUSINESS_SOFTWARE'`, [removal.id]);
    expect(task.status).toBe('PENDING');
  });

  it('records a seat and changes another of theirs at once without a deadlock', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT'), board = await account('Board Truckstop', 'TRUCKSTOP');
    const one = (await seat(riley, youpro, 'riley.one@example.test').expect(201)).body.id as string;
    const two = (await seat(riley, board, 'riley.two@example.test').expect(201)).body.id as string;
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: usDay('latest'), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id, version FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    await new Promise<void>(resolve => { const server = app.getHttpServer(); if (server.listening) resolve(); else server.listen(0, () => resolve()); });
    const [record, change] = await Promise.all([
      agents.it.post(`/api/it/removals/${removal.id}/seats/${one}`).set(headers).send({ version: removal.version }),
      agents.it.post(`/api/load-board-seats/${two}`).set(headers).send({ version: 1, action: 'EMAIL', signInEmail: 'riley.two.new@example.test' })]);
    // One may see the other's change (a 409 asks for a reload); neither fails with a deadlock.
    expect([200, 409]).toContain(record.status);
    expect([201, 409]).toContain(change.status);
  });

  // Section 84 review: the cases the sheet names.
  const leaveToday = async (memberId: string) => {
    const { version } = await profile(memberId);
    await agents.manager.post(`/api/dispatch/members/${memberId}/leave`).set(headers).send({ version, leftAt: usDay('latest'), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1 AND "cancelledAt" IS NULL`, [memberId]);
    return removal.id as string;
  };
  // Two requests at once on one agent: the server must already listen, or supertest starts it twice and one has no address.
  const listening = () => new Promise<void>(resolve => { const server = app.getHttpServer(); if (server.listening) resolve(); else server.listen(0, () => resolve()); });
  const detailOf = async (removalId: string) => (await agents.it.get(`/api/it/removals/${removalId}`).set(headers).expect(200)).body;
  const recorded = (removalId: string) => db.query(`SELECT metadata FROM it_removal_activity WHERE "requestId" = $1 AND event = 'SEAT_RECORDED'`, [removalId]);

  it('never lists a seat from before their rehire, even after a notice that time, and refuses it with 404 on a removal due today', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const old = (await seat(riley, youpro, 'old.riley@example.test').expect(201)).body.id as string;
    // Their first leaving: a notice, the seat ended as Left, then a rehire. Leaving today saves no new notice.
    await db.query(`INSERT INTO member_notices ("memberId", "lastDay", reason, "recordedBy", "createdAt", "finishedAt") VALUES ($1, (now() - interval '390 days')::date, 'First time.', $2, now() - interval '400 days', now() - interval '390 days')`, [riley, users.manager.id]);
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedHow" = 'LEFT', "endedAt" = now() - interval '390 days' WHERE id = $1`, [old]);
    await db.query(`INSERT INTO member_returns ("memberId", kind, "leftAt", "previousJoinedAt", "firstDay", "createdAt") VALUES ($1, 'REHIRE', now() - interval '390 days', now() - interval '900 days', (now() - interval '200 days')::date, now() - interval '200 days')`, [riley]);
    const open = (await seat(riley, await account('Northwind DAT'), 'riley.now@example.test').expect(201)).body.id as string;
    const removal = await leaveToday(riley);
    const detail = await detailOf(removal);
    expect(detail.seats.map((item: Row) => item.id)).toEqual([open]);
    expect(detail.seatsLeft).toBe(1);
    expect((await agents.it.post(`/api/it/removals/${removal}/seats/${old}`).set(headers).send({ version: detail.request.version }).expect(404)).body.message).toBe('This seat is no longer on the list: it was moved or ended on their page. Reload.');
    expect(await recorded(removal)).toEqual([]);
  });

  it('records a seat that already ended when they left without ending it again', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const id = (await seat(riley, youpro, 'riley.desk@example.test').expect(201)).body.id as string;
    const removal = await leaveToday(riley);
    // Ended with this leaving before IT's removal (as for someone recorded as Left from a file).
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedHow" = 'LEFT', "endedAt" = now() - interval '1 hour', "endedBy" = NULL WHERE id = $1`, [id]);
    const before = await db.query(`SELECT "endedAt", "endedBy" FROM member_load_board_seats WHERE id = $1`, [id]);
    let detail = await detailOf(removal);
    expect(detail.seats).toEqual([expect.objectContaining({ id, status: 'ENDED', record: 'ENDED', done: null })]);
    detail = (await agents.it.post(`/api/it/removals/${removal}/seats/${id}`).set(headers).send({ version: detail.request.version }).expect(200)).body;
    expect(detail.seatsLeft).toBe(0);
    expect(await db.query(`SELECT "endedAt", "endedBy" FROM member_load_board_seats WHERE id = $1`, [id])).toEqual(before);
    expect(await db.query(`SELECT 1 FROM dispatch_events WHERE "memberId" = $1 AND event = 'SEAT_CHANGED'`, [riley])).toEqual([]);
    expect(await recorded(removal)).toHaveLength(1);
  });

  it('refuses a cancelled removal, and stops They’re staying once IT recorded a seat', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const id = (await seat(riley, youpro, 'riley.desk@example.test').expect(201)).body.id as string;
    const { version } = await profile(riley);
    // Notice given earlier; now it is their last day, so IT may record and the manager may still cancel.
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    await db.query(`UPDATE member_notices SET "lastDay" = $2 WHERE "memberId" = $1`, [riley, usDay('latest')]);
    const [removal] = await db.query(`UPDATE it_removal_requests SET "dueOn" = $2 WHERE "memberId" = $1 RETURNING id`, [riley, usDay('latest')]);
    let detail = await detailOf(removal[0].id);
    await agents.it.post(`/api/it/removals/${removal[0].id}/seats/${id}`).set(headers).send({ version: detail.request.version }).expect(200);
    const member = await profile(riley);
    expect((await agents.manager.post(`/api/dispatch/members/${riley}/cancel-notice`).set(headers).send({ version: member.version, reason: 'Staying.' }).expect(409)).body.message)
      .toBe('IT has started removing their access, so this notice can’t be cancelled. Talk to IT.');
    // A removal cancelled another way is refused before anything changes.
    const other = await addOne('Sky'), skySeat = (await seat(other, youpro, 'sky.desk@example.test').expect(201)).body.id as string;
    const skyRemoval = await leaveToday(other);
    await db.query(`UPDATE it_removal_requests SET "cancelledAt" = now() WHERE id = $1`, [skyRemoval]);
    detail = await detailOf(skyRemoval);
    expect((await agents.it.post(`/api/it/removals/${skyRemoval}/seats/${skySeat}`).set(headers).send({ version: detail.request.version }).expect(409)).body.message).toBe('This removal was cancelled: the dispatcher is staying.');
    expect(await recorded(skyRemoval)).toEqual([]);
  });

  it('stops holding Completed when a seat becomes shared, and holds it again when the sharing ends', async () => {
    const riley = await addOne('Riley'), sky = await addOne('Sky'), youpro = await account('YouPro DAT');
    await seat(riley, youpro, 'shared.desk@example.test').expect(201);
    const removal = await leaveToday(riley);
    expect((await detailOf(removal)).seatsLeft).toBe(1);
    // A colleague who stays starts using the same sign-in: nothing to record any more.
    const skySeat = (await seat(sky, youpro, 'shared.desk@example.test').expect(201)).body;
    let detail = await detailOf(removal);
    expect(detail.seats).toEqual([expect.objectContaining({ record: 'NONE', sharedWith: ['Sky Fictional'] })]);
    expect(detail.seatsLeft).toBe(0);
    detail = (await agents.it.patch(`/api/it/removals/${removal}/tasks/BUSINESS_SOFTWARE`).set(headers).send({ version: detail.request.version, status: 'COMPLETED' }).expect(200)).body;
    // They stop: the seat needs a record again, and the removal can't finish without it.
    await agents.it.post(`/api/load-board-seats/${skySeat.id}`).set(headers).send({ version: skySeat.version, action: 'END', on: usDay('latest') }).expect(201);
    detail = await detailOf(removal);
    expect(detail.seatsLeft).toBe(1);
    for (const task of detail.tasks.filter((item: Row) => item.key !== 'BUSINESS_SOFTWARE')) {
      const response = await agents.it.patch(`/api/it/removals/${removal}/tasks/${task.key}`).set(headers).send({ version: detail.request.version, status: task.optional ? 'NOT_NEEDED' : 'COMPLETED' });
      if (response.status === 400) { expect(response.body.message).toMatch(/^Record each load board seat first/); break; }
      detail = response.body;
    }
    expect((await detailOf(removal)).request.completedAt).toBeNull();
  });

  it('shows a removal finished before section 84 with its stored seats and nothing to record', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    await seat(riley, youpro, 'riley.desk@example.test').expect(201);
    const removal = await leaveToday(riley);
    // Finished by the older API: the seats ended at the finish, no record rows.
    await db.query(`UPDATE member_load_board_seats SET status = 'ENDED', "endedHow" = 'LEFT', "endedAt" = now() WHERE "memberId" = $1`, [riley]);
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now() WHERE id = $1`, [removal]);
    const detail = await detailOf(removal);
    expect(detail.seatsLeft).toBe(0);
    expect(detail.seats).toEqual([expect.objectContaining({ account: 'YouPro DAT', done: null })]);
  });

  it('finishes a removal, records a seat and does a seat request at once without a deadlock', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT'), board = await account('Board Truckstop', 'TRUCKSTOP');
    const one = (await seat(riley, youpro, 'riley.one@example.test').expect(201)).body.id as string;
    const two = (await seat(riley, board, 'riley.two@example.test').expect(201)).body;
    const removal = await leaveToday(riley);
    let detail = (await agents.it.post(`/api/it/removals/${removal}/seats/${one}`).set(headers).send({ version: (await detailOf(removal)).request.version }).expect(200)).body;
    detail = (await agents.it.post(`/api/it/removals/${removal}/seats/${two.id}`).set(headers).send({ version: detail.request.version }).expect(200)).body;
    const last = detail.tasks.filter((item: Row) => item.status !== 'COMPLETED' && item.status !== 'NOT_NEEDED');
    for (const task of last.slice(0, -1)) detail = (await agents.it.patch(`/api/it/removals/${removal}/tasks/${task.key}`).set(headers).send({ version: detail.request.version, status: task.optional ? 'NOT_NEEDED' : 'COMPLETED' }).expect(200)).body;
    const final = last[last.length - 1];
    await listening();
    const [finish, change] = await Promise.all([
      agents.it.patch(`/api/it/removals/${removal}/tasks/${final.key}`).set(headers).send({ version: detail.request.version, status: final.optional ? 'NOT_NEEDED' : 'COMPLETED' }),
      agents.it.post(`/api/load-board-seats/${two.id}`).set(headers).send({ version: two.version, action: 'END', on: usDay('latest') })]);
    expect([200, 400, 409]).toContain(finish.status);
    expect([201, 409]).toContain(change.status);
    // A seat request done for someone on notice, against recording one of their seats.
    const sky = await addOne('Sky'), skySeat = (await seat(sky, youpro, 'sky.one@example.test').expect(201)).body.id as string;
    const skyVersion = (await profile(sky)).version;
    await agents.manager.post(`/api/dispatch/members/${sky}/leave`).set(headers).send({ version: skyVersion, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    const [skyRemoval] = await db.query(`SELECT id, version FROM it_removal_requests WHERE "memberId" = $1`, [sky]);
    const asked = (await agents.manager.post('/api/load-board-requests').set(headers).send({ memberId: sky, accountId: board, signInEmail: 'sky.board@example.test' }).expect(201)).body;
    const [done, recordSky] = await Promise.all([
      agents.it.post(`/api/load-board-requests/${asked.id}/done`).set(headers).send({ version: asked.version }),
      agents.it.post(`/api/it/removals/${skyRemoval.id}/seats/${skySeat}`).set(headers).send({ version: skyRemoval.version })]);
    expect(done.status).toBeLessThan(500);
    expect(recordSky.status).toBeLessThan(500);
  }, 90000);

  it('uses one leaving bound for removals and Rehire', async () => {
    const { leavingSince } = await import('../src/modules/load-boards/seats');
    const riley = await addOne('Riley');
    await db.query(`INSERT INTO member_notices ("memberId", "lastDay", reason, "recordedBy", "createdAt", "finishedAt") VALUES ($1, (now() - interval '390 days')::date, 'First time.', $2, now() - interval '400 days', now() - interval '390 days')`, [riley, users.manager.id]);
    await db.query(`INSERT INTO member_returns ("memberId", kind, "leftAt", "previousJoinedAt", "firstDay", "createdAt") VALUES ($1, 'REHIRE', now() - interval '390 days', now() - interval '900 days', (now() - interval '200 days')::date, now() - interval '200 days')`, [riley]);
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [riley]);
    const since = await leavingSince(db.manager, riley);
    // Not the notice from their first time: a day and a half before this leaving.
    expect(since!.getTime()).toBeGreaterThan(Date.now() - 2 * 24 * 3600_000);
  });

  it('reopens Load boards on an open removal when a seat is added during their notice', async () => {
    const riley = await addOne('Riley');
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: addDays(usDay('latest'), 10), reason: 'Moved on.' }).expect(201);
    const [removal] = await db.query(`SELECT id FROM it_removal_requests WHERE "memberId" = $1`, [riley]);
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED' WHERE "requestId" = $1 AND key = 'BUSINESS_SOFTWARE'`, [removal.id]);
    await seat(riley, await account('YouPro DAT'), 'ryan.sands@example.test').expect(201);
    const [after] = await db.query(`SELECT r.profile, t.status FROM it_removal_requests r JOIN it_removal_tasks t ON t."requestId" = r.id AND t.key = 'BUSINESS_SOFTWARE' WHERE r.id = $1`, [removal.id]);
    expect(after.status).toBe('PENDING');
    expect(after.profile.seats).toEqual([expect.objectContaining({ account: 'YouPro DAT' })]);
  });

  it('lets a seat still open after someone left be ended, as having left, and nothing else', async () => {
    const riley = await addOne('Riley'), youpro = await account('YouPro DAT');
    const open = (await seat(riley, youpro, 'riley@example.test').expect(201)).body;
    // Left with no removal of IT's to end the seat (as someone added from a file as Left).
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [riley]);
    const change = (body: Row) => agents.it.post(`/api/load-board-seats/${open.id}`).set(headers).send({ version: 1, ...body });
    expect((await change({ action: 'SUSPEND', on: usDay('latest') }).expect(409)).body.message).toBe('They have left. Their seat can only be ended.');
    await change({ action: 'MOVE', accountId: await account('Northwind DAT'), on: usDay('latest') }).expect(409);
    await change({ action: 'END', on: usDay('latest') }).expect(201);
    expect((await seatsOf(riley)).map((row: Row) => [row.status, row.endedHow])).toEqual([['ENDED', 'LEFT']]);
  });

  it('filters Dispatchers by load board account', async () => {
    const riley = await addOne('Riley'), kai = await addOne('Kai', { personalEmail: 'kai.home@example.test' });
    const youpro = await account('YouPro DAT');
    await seat(riley, youpro, 'ryan.sands@example.test').expect(201);
    const { body } = await agents.manager.get(`/api/dispatch/members?page=1&status=ALL&loadBoardAccountId=${youpro}`).set(headers).expect(200);
    expect(body.items.map((row: Row) => row.id)).toEqual([riley]);
    expect(body.options.loadBoardAccounts.map((row: Row) => row.name)).toContain('YouPro DAT');
    expect(kai).toBeTruthy();
  });

  it('turns the sign-ins recorded before it into seats when the migration runs', async () => {
    const riley = await addOne('Riley', { datEmail: 'riley.dat@example.test' }), gone = await addOne('Gone', { personalEmail: 'gone.home@example.test', truckstopEmail: 'gone.ts@example.test' });
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [gone]);
    await undoTo(db, 'EmergencyAdministrator1793570000000'); // every newer migration, with nothing recorded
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
    await db.undoLastMigration(); // LoadBoardSeats
    await db.runMigrations();
    expect((await seatsOf(riley)).map((row: Row) => [row.account, row.signInEmail, row.status])).toEqual([['DAT account not recorded', 'riley.dat@example.test', 'ACTIVE']]);
    expect((await seatsOf(gone)).map((row: Row) => [row.account, row.status, row.endedHow])).toEqual([['Truckstop account not recorded', 'ENDED', 'LEFT']]);
  });
  it('refuses a rollback once a real account is recorded', async () => {
    await account('YouPro DAT');
    const runner = db.createQueryRunner();
    const { LoadBoardSeats1793240000000: Migration } = await import('../src/database/migrations/1793240000000-LoadBoardSeats');
    await expect(new Migration().down(runner)).rejects.toThrow('Refusing to roll back while load board accounts');
    await runner.release();
  });
});
