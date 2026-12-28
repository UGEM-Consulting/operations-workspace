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
import { ListsModule } from '../src/modules/lists/lists.module';
import { onboardingMessage, onboardingUpdates, type OnboardingUpdate } from '../src/modules/updates/onboarding-group';
import { clearTables } from './clear-tables';
type Agent = ReturnType<typeof request.agent>;
type Key = 'manager' | 'it' | 'lead';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 48 (approved 2026-11-30): load boards connected everywhere, the accounts-only MC and the onboarding group.
integration('Load boards connected (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>;
  const password = randomBytes(24).toString('base64url');
  const users: Record<Key, User> = {} as never, agents: Record<Key, Agent> = {} as never;
  let northwind = '', lakeside = '';
  const base = (row: number, name: string, extra: Row = {}): Row => ({ row, firstName: name, lastName: 'Fictional', mc: 'Northwind Freight', team: 'Red team', jobTitle: 'Dispatcher', startedOn: '2024-03-04', personalEmail: `${name.toLowerCase()}.home@example.test`, ...extra });
  const addOne = async (name: string, extra: Row = {}) => (await agents.manager.post('/api/dispatch/existing/add').set(headers).send({ rows: [base(2, name, extra)] }).expect(201)).body.members[0].id as string;
  const account = async (name: string, mcId: string, provider = 'DAT') => (await agents.it.post('/api/lists/load-board-accounts').set(headers).send({ provider, name, mcId }).expect(201)).body.id as string;
  const profile = async (id: string) => (await agents.manager.get(`/api/dispatch/members/${id}`).set(headers).expect(200)).body;
  const seatsOf = (id: string) => db.query(`SELECT s.*, a.name AS account FROM member_load_board_seats s JOIN load_board_accounts a ON a.id = s."accountId" WHERE s."memberId" = $1 ORDER BY s."createdAt"`, [id]);

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000',
      WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, ItModule, WorkspaceModule, DispatchModule, LoadBoardsModule, ListsModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
  }, 30000);
  beforeEach(async () => {
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, invitations, mcs, job_titles, dispatch_events, dispatch_members, teams, member_assignments, notification_deliveries, it_removal_requests, list_events, telegram_groups, telegram_group_deliveries CASCADE');
    await db.query('DELETE FROM load_board_accounts WHERE NOT placeholder');
    await db.query(`INSERT INTO load_board_accounts (provider, name, "nameKey", placeholder) VALUES ('DAT', 'DAT account not recorded', 'dat account not recorded', true), ('TRUCKSTOP', 'Truckstop account not recorded', 'truckstop account not recorded', true) ON CONFLICT DO NOTHING`);
    const passwordHash = await hashPassword(password);
    for (const [key, role] of [['manager', Role.DISPATCHER_MANAGER], ['it', Role.IT_SPECIALIST], ['lead', Role.TEAM_LEAD]] as const)
      users[key] = await db.getRepository(User).save({ firstName: 'Fictional', lastName: key, email: `connected.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    for (const key of ['manager', 'it'] as const) { agents[key] = request.agent(app.getHttpServer()); await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200); }
    [{ id: northwind }] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Northwind Freight','northwind freight') RETURNING id`);
    [{ id: lakeside }] = await db.query(`INSERT INTO mcs (name,"nameKey") VALUES ('Lakeside Carriers','lakeside carriers') RETURNING id`);
    await db.query(`INSERT INTO teams (name,"nameKey","mcId") VALUES ('Red team','red team',$1)`, [northwind]);
    await db.query(`INSERT INTO job_titles (name,"nameKey") VALUES ('Dispatcher','dispatcher')`);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE invitations, mcs, dispatch_events, it_removal_requests, users, list_events, telegram_groups CASCADE'); await db.query('DELETE FROM load_board_accounts WHERE NOT placeholder'); await db.destroy(); } });

  it('lets a dispatch manager ask IT for a seat, shows each seat’s MC, and adds it when IT says so', async () => {
    const riley = await addOne('Riley'), dat = await account('Northwind DAT', northwind);
    const asked = (await agents.manager.post('/api/load-board-requests').set(headers).send({ memberId: riley, accountId: dat, signInEmail: 'riley@example.test', note: 'Starts Monday.' }).expect(201)).body;
    expect(asked).toMatchObject({ kind: 'ADD', status: 'WAITING', source: 'MANAGER', account: 'Northwind DAT', mc: 'Northwind Freight' });
    // The same account again waits for the first; IT can't ask, and nothing is a seat yet.
    await agents.manager.post('/api/load-board-requests').set(headers).send({ memberId: riley, accountId: dat, signInEmail: 'riley@example.test' }).expect(409);
    await agents.it.post('/api/load-board-requests').set(headers).send({ memberId: riley, accountId: dat, signInEmail: 'riley@example.test' }).expect(403);
    expect(await seatsOf(riley)).toEqual([]);
    expect((await db.query(`SELECT kind FROM notification_deliveries WHERE "referenceId" = $1`, [asked.id])).map((row: Row) => row.kind)).toEqual(['LB_SEAT_WAITING']);
    // IT sees it in IT tasks (seats=1 only) and in the sidebar count.
    const tasks = (await agents.it.get('/api/it/tasks').query({ view: 'seats', seats: '1', page: 1, pageSize: 20 }).set(headers).expect(200)).body;
    expect(tasks.items.map((row: Row) => [row.kind, row.name, row.mc, row.team])).toEqual([['SEAT', 'Riley Fictional', 'Northwind Freight', 'Northwind DAT · DAT']]);
    expect(tasks.stats.seats).toBe(1);
    const page = (await agents.it.get(`/api/load-board-requests/${asked.id}`).set(headers).expect(200)).body;
    expect(page.person).toMatchObject({ name: 'Riley Fictional', mc: 'Northwind Freight' });
    await agents.manager.post(`/api/load-board-requests/${asked.id}/done`).set(headers).send({ version: 1 }).expect(403);
    expect((await agents.it.post(`/api/load-board-requests/${asked.id}/done`).set(headers).send({ version: 1 }).expect(201)).body.status).toBe('DONE');
    // Someone else had it open: whichever version they hold, their page offers Reload.
    for (const version of [1, 2]) expect((await agents.it.post(`/api/load-board-requests/${asked.id}/done`).set(headers).send({ version }).expect(409)).body.reason).toBe('RELOAD');
    const seats = (await profile(riley)).loadBoardSeats;
    expect(seats).toEqual([expect.objectContaining({ account: 'Northwind DAT', mc: 'Northwind Freight', accountsOnly: false, signInEmail: 'riley@example.test', status: 'ACTIVE' })]);
    expect((await db.query(`SELECT kind FROM portal_notifications WHERE "seatRequestId" = $1 AND "recipientId" = $2`, [asked.id, users.manager.id])).map((row: Row) => row.kind)).toEqual(['IT_SEAT_DONE']);
    expect((await profile(riley)).seatRequests).toEqual([expect.objectContaining({ id: asked.id, status: 'DONE' })]);
    const events = await db.query(`SELECT event, metadata FROM dispatch_events WHERE "memberId" = $1 AND event LIKE 'SEAT%' ORDER BY "createdAt"`, [riley]);
    expect(events.map((row: Row) => row.event)).toEqual(['SEAT_REQUESTED', 'SEAT_ADDED']);
    expect(JSON.stringify(events)).not.toContain('@');
  });

  it('sends a team lead’s ask to the dispatch manager first, who sends it to IT or declines it', async () => {
    const jordan = await addOne('Jordan'), sky = await addOne('Sky', { personalEmail: 'sky.home@example.test' });
    await db.query(`UPDATE teams SET "leadMemberId" = $1`, [jordan]);
    await db.query(`UPDATE dispatch_members SET "accountUserId" = $1 WHERE id = $2`, [users.lead.id, jordan]);
    agents.lead = request.agent(app.getHttpServer());
    await agents.lead.post('/api/auth/login').set(headers).send({ email: users.lead.email, password }).expect(200);
    const dat = await account('Lakeside DAT', lakeside);
    expect((await agents.lead.get('/api/team/load-board-accounts').set(headers).expect(200)).body.map((row: Row) => [row.name, row.mc])).toEqual([['Lakeside DAT', 'Lakeside Carriers']]);
    await agents.lead.post('/api/team/load-board-requests').set(headers).send({ memberId: sky, accountId: dat, note: '' }).expect(400);
    const ask = (await agents.lead.post('/api/team/load-board-requests').set(headers).send({ memberId: sky, accountId: dat, note: 'Covering Lakeside loads.' }).expect(201)).body;
    expect(ask).toMatchObject({ status: 'ASKED', source: 'LEAD', signInEmail: null });
    // Every active dispatch manager (Sky came from a file, with no responsible manager) gets the alert; IT gets nothing yet.
    expect((await db.query(`SELECT kind, "recipientId" FROM notification_deliveries WHERE "referenceId" = $1`, [ask.id]))).toEqual([{ kind: 'LB_SEAT_ASKED', recipientId: users.manager.id }]);
    await agents.it.post(`/api/load-board-requests/${ask.id}/done`).set(headers).send({ version: 1 }).expect(409);
    expect((await agents.manager.get('/api/dispatch/summary').set(headers).expect(200)).body.seatAsks).toBe(1);
    const sent = (await agents.manager.post(`/api/load-board-requests/${ask.id}/send`).set(headers).send({ version: 1, signInEmail: 'sky@example.test' }).expect(201)).body;
    expect(sent).toMatchObject({ status: 'WAITING', signInEmail: 'sky@example.test' });
    expect((await agents.it.post(`/api/load-board-requests/${ask.id}/cant`).set(headers).send({ version: 2, note: 'Lakeside has no free seat.' }).expect(201)).body).toMatchObject({ status: 'CANT', decisionNote: 'Lakeside has no free seat.' });
    // A second ask declined with a note the lead reads; someone outside their teams can't be asked for.
    const again = (await agents.lead.post('/api/team/load-board-requests').set(headers).send({ memberId: sky, accountId: dat, note: 'Still needed.' }).expect(201)).body;
    await agents.manager.post(`/api/load-board-requests/${again.id}/decline`).set(headers).send({ version: 1, note: 'Use the shared seat.' }).expect(201);
    const asks = (await agents.lead.get('/api/team/load-board-requests').set(headers).expect(200)).body;
    expect(asks.map((row: Row) => [row.status, row.decisionNote])).toEqual([['DECLINED', 'Use the shared seat.'], ['CANT', 'Lakeside has no free seat.']]);
    expect(JSON.stringify(asks)).not.toContain('@');
    // History names the account each request was about, never the sign-in (Dispatch review, item 10).
    const history = (await profile(sky)).timeline.entries as { title: string; body: string | null }[];
    expect(history.map(entry => entry.title)).toEqual(expect.arrayContaining(['Team lead asked for a load board seat on Lakeside DAT', 'Seat request sent to IT: a seat on Lakeside DAT',
      'IT couldn’t do a seat request: a seat on Lakeside DAT', 'Seat request declined: a seat on Lakeside DAT']));
    expect(JSON.stringify(history)).not.toContain('sky@example.test');
    await db.query(`UPDATE member_assignments SET "teamId" = NULL WHERE "memberId" = $1`, [sky]);
    await agents.lead.post('/api/team/load-board-requests').set(headers).send({ memberId: sky, accountId: dat, note: 'Again.' }).expect(404);
  });

  it('asks IT to move or end seats with a move to another MC, and suspends seats for a leave', async () => {
    const riley = await addOne('Riley', { companyEmail: 'riley.work@example.test' });
    const nw = await account('Northwind DAT', northwind), lk = await account('Lakeside DAT', lakeside);
    const seat = (await agents.it.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: nw, signInEmail: 'riley@example.test', startedOn: '2025-02-01' }).expect(201)).body.id;
    const { version } = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/move`).set(headers).send({ version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Lakeside needs help.', seats: [{ seatId: seat, action: 'MOVE', accountId: lk }] }).expect(201);
    const [move] = await db.query(`SELECT * FROM load_board_seat_requests WHERE "memberId" = $1`, [riley]);
    expect(move).toMatchObject({ kind: 'MOVE', source: 'MOVE', status: 'WAITING', seatId: seat, accountId: lk, signInEmail: 'riley@example.test' });
    await agents.it.post(`/api/load-board-requests/${move.id}/done`).set(headers).send({ version: 1 }).expect(201);
    // History names both ends of a move, with each provider.
    expect((await profile(riley)).timeline.entries.map((entry: Row) => entry.title)).toContain('Load board seat to move from Northwind DAT to Lakeside DAT, with the move');
    expect((await seatsOf(riley)).map((row: Row) => [row.account, row.status, row.endedHow])).toEqual([['Northwind DAT', 'ENDED', 'MOVED'], ['Lakeside DAT', 'ACTIVE', null]]);
    // Leave: completing Business software suspends their open seats; the return's restore resumes only those.
    const before = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/on-leave`).set(headers).send({ version: before.version, firstDay: usDay('latest'), backOn: addDays(usDay('latest'), 7), reason: 'Family time.', emailWhileAway: 'AUTO_REPLY' }).expect(201);
    const [suspend] = await db.query(`SELECT id, version FROM it_leave_requests WHERE "memberId" = $1 AND kind = 'SUSPEND'`, [riley]);
    const leavePage = (await agents.it.get(`/api/it/leave/${suspend.id}`).set(headers).expect(200)).body;
    expect(leavePage.seats.map((row: Row) => [row.account, row.status])).toEqual([['Lakeside DAT', 'ACTIVE']]);
    await agents.it.patch(`/api/it/leave/${suspend.id}/tasks/BUSINESS_SOFTWARE`).set(headers).send({ version: suspend.version, status: 'COMPLETED' }).expect(200);
    expect((await seatsOf(riley)).filter((row: Row) => row.status !== 'ENDED').map((row: Row) => row.status)).toEqual(['SUSPENDED']);
    const away = (await profile(riley)).version;
    await agents.manager.post(`/api/dispatch/members/${riley}/on-leave/return`).set(headers).send({ version: away }).expect(201);
    const [restore] = await db.query(`SELECT id, version FROM it_leave_requests WHERE "memberId" = $1 AND kind = 'RESTORE'`, [riley]);
    await agents.it.patch(`/api/it/leave/${restore.id}/tasks/BUSINESS_SOFTWARE`).set(headers).send({ version: restore.version, status: 'COMPLETED' }).expect(200);
    expect((await seatsOf(riley)).filter((row: Row) => row.status !== 'ENDED').map((row: Row) => [row.status, row.suspendedByLeaveId])).toEqual([['ACTIVE', null]]);
  });

  it('keeps seat requests to what IT can do, and gives leave-suspended seats back when a leaving is undone', async () => {
    const riley = await addOne('Riley');
    const nw = await account('Northwind DAT', northwind), lk = await account('Lakeside DAT', lakeside), other = await account('Spare seats', northwind);
    const seat = (await agents.it.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: nw, signInEmail: 'riley@example.test', startedOn: '2025-02-01' }).expect(201)).body.id;
    // A move to Lakeside can't send the seat to another Northwind account.
    const first = await profile(riley);
    expect((await agents.manager.post(`/api/dispatch/members/${riley}/move`).set(headers).send({ version: first.version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Lakeside.', seats: [{ seatId: seat, action: 'MOVE', accountId: other }] }).expect(400)).body.message).toBe('Choose an account at the MC they move to.');
    // A request for an account they then get a seat on can't be done twice.
    const asked = (await agents.manager.post('/api/load-board-requests').set(headers).send({ memberId: riley, accountId: lk, signInEmail: 'riley@example.test' }).expect(201)).body;
    const lkSeat = (await agents.it.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: lk, signInEmail: 'riley@example.test', startedOn: '2025-02-01' }).expect(201)).body.id;
    const has = (await agents.it.post(`/api/load-board-requests/${asked.id}/done`).set(headers).send({ version: 1 }).expect(409)).body;
    expect(has.message).toMatch(/already have a seat on this account/); expect(has.reason).toBeUndefined(); // Can’t do it stays open to them.
    // A move can't send a seat to an account they already hold.
    const holding = await profile(riley);
    expect((await agents.manager.post(`/api/dispatch/members/${riley}/move`).set(headers).send({ version: holding.version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Lakeside.', seats: [{ seatId: seat, action: 'MOVE', accountId: lk }] }).expect(409)).body.message).toBe('They already have a seat on one of those accounts.');
    // Only seats on the MC they leave change with a move: not one on Lakeside's account.
    expect((await agents.manager.post(`/api/dispatch/members/${riley}/move`).set(headers).send({ version: holding.version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Lakeside.', seats: [{ seatId: lkSeat, action: 'END' }] }).expect(400)).body.message).toBe('Only seats on the accounts of the MC they leave change with a move.');
    // On leave with the seats suspended, then marked as leaving today: open requests stop, and undoing it gives the seats back.
    const before = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/on-leave`).set(headers).send({ version: before.version, firstDay: usDay('latest'), backOn: addDays(usDay('latest'), 7), reason: 'Family time.' }).expect(201);
    const [suspend] = await db.query(`SELECT id, version FROM it_leave_requests WHERE "memberId" = $1 AND kind = 'SUSPEND'`, [riley]);
    await agents.it.patch(`/api/it/leave/${suspend.id}/tasks/BUSINESS_SOFTWARE`).set(headers).send({ version: suspend.version, status: 'COMPLETED' }).expect(200);
    expect((await seatsOf(riley)).map((row: Row) => row.status)).toEqual(['SUSPENDED', 'SUSPENDED']);
    const waiting = (await agents.manager.post('/api/load-board-requests').set(headers).send({ memberId: riley, accountId: other, signInEmail: 'riley@example.test' }).expect(201)).body;
    const away = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version: away.version, leftAt: usDay('latest'), reason: 'Moving away.' }).expect(201);
    expect((await db.query(`SELECT status FROM load_board_seat_requests WHERE id = $1`, [waiting.id]))[0].status).toBe('CANCELLED');
    // Each request leaving cancelled has its History entry, listed below Left (newest first) though written with it.
    const leftTitles: string[] = (await profile(riley)).timeline.entries.map((entry: Row) => entry.title);
    expect(leftTitles.indexOf('Left')).toBeGreaterThanOrEqual(0);
    expect(leftTitles.indexOf('Left')).toBeLessThan(leftTitles.findIndex(title => title.startsWith('Seat request cancelled when they left')));
    expect(leftTitles).toEqual(expect.arrayContaining(['Seat request cancelled when they left: a seat on Spare seats (DAT)', 'Seat request cancelled when they left: a seat on Lakeside DAT']));
    const gone = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/undo-leaving`).set(headers).send({ version: gone.version, reason: 'A mistake.' }).expect(201);
    expect((await seatsOf(riley)).map((row: Row) => [row.status, row.suspendedByLeaveId])).toEqual([['ACTIVE', null], ['ACTIVE', null]]);
  });

  it('rechecks a lead’s ask when it is sent, and an undo never reopens a period on an accounts-only MC', async () => {
    const riley = await addOne('Riley'), nw = await account('Northwind DAT', northwind);
    // A team lead asked; meanwhile IT added that seat directly, so Send to IT refuses.
    const [ask] = await db.query(`INSERT INTO load_board_seat_requests ("memberId", kind, "accountId", source, status, "askedBy", note) VALUES ($1, 'ADD', $2, 'LEAD', 'ASKED', $3, 'Needed.') RETURNING id`, [riley, nw, users.manager.id]);
    await agents.it.post('/api/load-board-seats').set(headers).send({ memberId: riley, accountId: nw, signInEmail: 'riley@example.test', startedOn: '2025-02-01' }).expect(201);
    expect((await agents.manager.post(`/api/load-board-requests/${ask.id}/send`).set(headers).send({ version: 1, signInEmail: 'riley@example.test' }).expect(409)).body.message).toBe('They already have a seat on this account.');
    // Left today, then their MC is kept for accounts only: undoing the leaving leaves them without an MC and team to set.
    const before = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version: before.version, leftAt: usDay('latest'), reason: 'Moving away.' }).expect(201);
    await db.query(`UPDATE mcs SET "accountsOnly" = true WHERE id = $1`, [northwind]);
    const gone = await profile(riley);
    await agents.manager.post(`/api/dispatch/members/${riley}/undo-leaving`).set(headers).send({ version: gone.version, reason: 'A mistake.' }).expect(201);
    expect((await db.query(`SELECT count(*)::integer AS n FROM member_assignments WHERE "memberId" = $1 AND "endedAt" IS NULL`, [riley]))[0].n).toBe(0);
    await db.query(`UPDATE mcs SET "accountsOnly" = false WHERE id = $1`, [northwind]);
  });

  it('keeps an accounts-only MC away from dispatchers, and counts the accounts that use an MC', async () => {
    const riley = await addOne('Riley');
    const mcs = async () => (await agents.manager.get('/api/lists/mcs').set(headers).expect(200)).body.items;
    const nw = (await mcs()).find((row: Row) => row.id === northwind);
    // Northwind has a dispatcher and a team, so it can't be accounts only.
    expect((await agents.manager.patch(`/api/lists/mcs/${northwind}`).set(headers).send({ version: nw.version, accountsOnly: true }).expect(409)).body.message).toMatch(/1 dispatcher and 1 team/);
    const lk = (await mcs()).find((row: Row) => row.id === lakeside);
    expect((await agents.manager.patch(`/api/lists/mcs/${lakeside}`).set(headers).send({ version: lk.version, accountsOnly: true }).expect(200)).body).toMatchObject({ accountsOnly: true });
    await account('Lakeside DAT', lakeside);
    expect((await mcs()).find((row: Row) => row.id === lakeside)).toMatchObject({ accountsOnly: true, loadBoards: 1, usage: 0 });
    // Nobody is moved there, and it can't be archived while the account uses it.
    const { version } = await profile(riley);
    expect((await agents.manager.post(`/api/dispatch/members/${riley}/move`).set(headers).send({ version, mcId: lakeside, teamId: null, startedAt: usDay('latest'), reason: 'Try it.' }).expect(400)).body.message).toMatch(/load board accounts and emails only/);
    const now = (await mcs()).find((row: Row) => row.id === lakeside);
    expect((await agents.manager.patch(`/api/lists/mcs/${lakeside}`).set(headers).send({ version: now.version, archived: true }).expect(409)).body.message).toMatch(/1 load board account/);
    // Someone who left may have worked there: a Left row names it, and Add one person offers it; someone here now can't be placed there.
    const row = { row: 1, firstName: 'Drew', lastName: 'Calloway', position: 'Dispatcher', status: 'Left', leftOn: '', leftReason: 'Moved on.', mc: 'Lakeside Carriers', team: '', jobTitle: '' };
    const checked = (await agents.manager.post('/api/dispatch/existing/check').set(headers).send({ rows: [row, { ...row, row: 2, firstName: 'Kai', status: 'Active', leftReason: '' }] }).expect(201)).body.rows;
    expect(checked.map((item: Row) => item.status)).toEqual(['READY', expect.not.stringMatching(/^READY$/)]);
    expect((await agents.manager.get('/api/dispatch/existing/options').set(headers).expect(200)).body).toMatchObject({ accountsOnlyMcs: [{ id: lakeside, name: 'Lakeside Carriers' }] });
  });

  it('queues onboarding and offboarding updates for a linked group, naming the person when sent', async () => {
    const riley = await addOne('Riley');
    // No group linked: nothing is queued (the group-only alert reaches no one, as team lead sign-ins).
    const notice = async (lastDay: string) => { const version = (await profile(riley)).version; return agents.manager.post(`/api/dispatch/members/${riley}/leave`).set(headers).send({ version, leftAt: lastDay, reason: 'Moving away.' }).expect(201); };
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ('-1001', 'Onboarding / Offboarding', 'ONBOARDING', $1)`, [users.manager.id]);
    const lastDay = addDays(usDay('latest'), 10);
    await notice(lastDay);
    const rows = await db.query(`SELECT kind, "referenceId" FROM telegram_group_deliveries`);
    expect(rows).toEqual([{ kind: 'ONB_LEAVING', referenceId: riley }]);
    // Section 49: an icon, what happened, the name, and details read at send time; never the reason.
    const [update] = await onboardingUpdates(db, 'ONB_LEAVING', [riley]) as OnboardingUpdate[];
    expect(update).toMatchObject({ icon: '👋', what: 'Leaving', name: 'Riley Fictional', path: `/dispatch/dispatchers/${riley}` });
    expect(update.details).toMatch(/^Dispatcher at Northwind Freight \(Red team\) · last day [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2} · by Fictional manager$/);
    expect(update.details).not.toContain('Moving away');
    // IT setup done lists only what IT set up: a seat recorded outside a setup isn't named, and never a sign-in.
    const dat = await account('Northwind DAT', northwind);
    await db.query(`INSERT INTO member_load_board_seats ("memberId", "accountId", "signInEmail", status, "startedAt") VALUES ($1, $2, 'riley@example.test', 'ACTIVE', now())`, [riley, dat]);
    const [setup, gone] = await onboardingUpdates(db, 'ONB_SETUP_DONE', [riley, '00000000-0000-0000-0000-000000000000']);
    expect((setup as OnboardingUpdate).details).toBe('Northwind Freight (Red team)');
    expect(gone).toBeNull();
    // One message: a bold header, bold names, a button per person; a record that can't be read is counted instead.
    const message = (await onboardingMessage(db, [{ kind: 'ONB_LEAVING', referenceId: riley }, { kind: 'ONB_SETUP_DONE', referenceId: riley }, { kind: 'ONB_REMOVED', referenceId: '00000000-0000-0000-0000-000000000000' }], 'https://workspace.example.test'))!;
    expect(message.html).toBe(true);
    expect(message.text).toBe(`<b>Onboarding and offboarding</b>\n\n👋 Leaving: <b>Riley Fictional</b>\n${update.details}\n\n💻 IT setup done: <b>Riley Fictional</b>\nNorthwind Freight (Red team)\n\nAccess removed for 1 person.`);
    expect(message.text).not.toContain('riley@example.test');
    expect(message.keyboard).toEqual([[{ text: 'Riley Fictional', url: `https://workspace.example.test/dispatch/dispatchers/${riley}` }], [{ text: 'Open dispatchers', url: 'https://workspace.example.test/dispatch/dispatchers' }]]);
    // A notice cancelled before the message went: the update is left out, and with nothing else there's no message.
    const current = (await profile(riley)).version;
    await agents.manager.post(`/api/dispatch/members/${riley}/cancel-notice`).set(headers).send({ version: current, reason: 'Staying after all.' }).expect(201);
    expect(await onboardingUpdates(db, 'ONB_LEAVING', [riley])).toEqual([false]);
    expect(await onboardingMessage(db, [{ kind: 'ONB_LEAVING', referenceId: riley }], 'https://workspace.example.test')).toBeNull();
  });
});
