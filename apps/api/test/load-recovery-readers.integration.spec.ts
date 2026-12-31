import { randomBytes, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { AuthModule } from '../src/modules/auth/auth.module';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { LoadRecoveryModule } from '../src/modules/load-recovery/load-recovery.module';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { WorkspaceModule } from '../src/modules/workspace/workspace.module';
import { ViewModule } from '../src/modules/view/view.module';
import { clearTables } from './clear-tables';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'riley' | 'gm' | 'admin' | 'emergency' | 'manager' | 'lead' | 'director' | 'safetyLead' | 'safety' | 'it' | 'claims' | 'viewer';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 98 slice 4 (approved Dec 28, 2026): reporting, the pages of Dispatch, team leads and Safety, and when the group is told. Fictional only.
integration('Load recovery for those who report and read it (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, headers: Record<string, string>;
  let northwind: string, red: string, blue: string, mine: string, other: string;
  const password = randomBytes(24).toString('base64url'), users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>;
  const PEOPLE: Record<Key, [Role, string, string]> = { riley: [Role.RECOVERY_MANAGER, 'Riley', 'Stone'], gm: [Role.GENERAL_MANAGER, 'Gale', 'Marsh'], admin: [Role.SYSTEM_ADMIN, 'Alex', 'Reed'], emergency: [Role.SYSTEM_ADMIN, 'Emery', 'Spare'],
    manager: [Role.DISPATCHER_MANAGER, 'Avery', 'Quinn'], lead: [Role.TEAM_LEAD, 'Lee', 'Ford'], director: [Role.SAFETY_MANAGER, 'Morgan', 'Hale'], safetyLead: [Role.SAFETY_LEAD, 'Sky', 'Lane'], safety: [Role.SAFETY_STAFF, 'Toni', 'West'], it: [Role.IT_SPECIALIST, 'Casey', 'Nguyen'], claims: [Role.INSURANCE_CLAIMS_MANAGER, 'Drew', 'Sutton'], viewer: [Role.VIEWER, 'Pat', 'Grant'] };
  const READERS = ['manager', 'lead', 'director', 'safetyLead', 'safety'] as Key[];
  const form = (over: Row = {}): Row => ({ driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', trailerNumber: 'T-14', phone: '(202) 555-0119', mcId: northwind, dispatcherId: mine, problem: 'TRUCK', note: 'Trailer axle failed.',
    exactPlace: 'Truck stop, exit 401', loadNumber: '448812', broker: 'Fictional Brokerage', deliveryDue: '2026-12-29T08:00', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL', ...over });
  const send = (method: 'post' | 'patch', path: string, body: Row, status: number, key: Key = 'riley') => agents[key][method](`/api/load-recoveries${path}`).set(headers).send(body).expect(status);
  const read = (path: string, key: Key, status = 200) => agents[key].get(`/api/load-recoveries${path}`).set(headers).expect(status);
  const get = async (path: string, key: Key = 'riley') => (await read(path, key)).body;
  const report = async (over: Row = {}, key: Key = 'manager') => (await send('post', '/report', form(over), 201, key)).body as { id: string; numberLabel: string };
  const version = async (id: string) => (await get(`/${id}`)).recovery.version as number;
  const step = async (id: string, method: 'post' | 'patch', path: string, body: Row) => (await send(method, `/${id}${path}`, { ...body, version: await version(id) }, 200)).body;
  const told = async () => (await db.query(`SELECT kind, "recipientId", "referenceId" FROM notification_deliveries ORDER BY "createdAt"`)) as { kind: string; recipientId: string; referenceId: string }[];
  const START = { price: '$5,000.00', wholeMiles: '1,000', milesDriven: '500', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL' };
  const asked = (over: Row = {}): Row => ({ driverName: 'Jo Kim', truckNumber: '207', truckType: 'SEMI', mcId: northwind, phone: '(202) 555-0127', place: 'Omaha, NE', emptyMiles: '80', answer: 'YES', pay: '3111', ...over });
  const giving = (): Row => ({ take: 'OWN', pay: '3111', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', hoursOk: true, brokerOk: true });
  /** Reported, started, two drivers asked and the load given to Jo. */
  async function onTheWay(over: Row = {}) {
    const { id } = await report(over); await step(id, 'post', '/start', {}); await step(id, 'patch', '/price-miles', START);
    const { driverId } = await step(id, 'post', '/drivers', asked()); await step(id, 'post', '/drivers', asked({ driverName: 'Robin Cole', truckNumber: '777', phone: '(202) 555-0151', answer: 'NO', pay: '' }));
    await step(id, 'post', `/drivers/${driverId}/give`, giving());
    return { id, driver: driverId as string };
  }

  beforeAll(async () => {
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, LoadRecoveryModule, ViewModule, WorkspaceModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, dispatch_members, load_recoveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const key of Object.keys(PEOPLE) as Key[]) {
      const [role, firstName, lastName] = PEOPLE[key];
      users[key] = await db.getRepository(User).save({ firstName, lastName, email: `lrr.${key.toLowerCase()}@example.test`, role, status: UserStatus.ACTIVE, emergency: key === 'emergency', passwordHash });
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id); agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    [{ id: northwind }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    const member = async (first: string, account: string | null = null) => (await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt", "accountUserId") VALUES ($1, 'Santos', now(), $2) RETURNING id`, [first, account]))[0].id as string;
    const leader = await member('Lee', users.lead.id); mine = await member('Riley'); other = await member('Harper');
    [{ id: red }] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId", "leadMemberId") VALUES ('Red team', 'red team', $1, $2) RETURNING id`, [northwind, leader]);
    [{ id: blue }] = await db.query(`INSERT INTO teams (name, "nameKey", "mcId") VALUES ('Blue team', 'blue team', $1) RETURNING id`, [northwind]);
  }, 30000);
  beforeEach(async () => {
    await db.query(`UPDATE load_recoveries SET "stoppedDriverId" = NULL`); for (const table of ['load_recovery_told', 'load_recovery_approvals', 'load_recovery_events', 'load_recovery_choices', 'load_recovery_costs', 'load_recovery_drivers', 'load_recoveries', 'telegram_group_deliveries', 'telegram_groups', 'notification_deliveries', 'member_assignments', 'login_attempts']) await db.query(`DELETE FROM ${table}`);
    for (const [member, team] of [[mine, red], [other, blue]]) await db.query(`INSERT INTO member_assignments ("memberId", "mcId", "teamId", "startedAt") VALUES ($1, $2, $3, now())`, [member, northwind, team]);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) { await clearTables(db, 'TRUNCATE load_recoveries, teams, dispatch_members, mcs, users CASCADE'); await db.destroy(); } });

  it('takes a report from Dispatch, team leads and all of Safety: New, with nobody working on it, and what they typed', async () => {
    for (const key of READERS) {
      const { id, numberLabel } = await report({ loadNumber: key }, key), page = await get(`/${id}`);
      expect(numberLabel).toMatch(/^LR-\d{4,}$/); expect(page.events).toEqual([expect.objectContaining({ kind: 'REPORTED', by: `${PEOPLE[key][1]} ${PEOPLE[key][2]}`, body: null })]);
      expect(page.recovery).toMatchObject({ status: 'NEW', manager: null, managerId: null, createdBy: `${PEOPLE[key][1]} ${PEOPLE[key][2]}`, createdByRole: PEOPLE[key][0], driverName: 'Sam Rivera', phone: '(202) 555-0119', exactPlace: 'Truck stop, exit 401', stoppedAt: 'Lincoln, NE', deliveryDue: '2026-12-29T08:00', version: 1 });
    }
    // Only what a report has: no load number is needed, and a claim number isn't theirs to give.
    const { id } = await report({ loadNumber: '', phone: '', trailerNumber: '', broker: '', origin: '', deliversTo: '', deliveryDue: '', note: '', exactPlace: '', dispatcherId: '', problem: 'ACCIDENT', claimNumber: 'C-0013' });
    expect((await get(`/${id}`)).recovery).toMatchObject({ loadNumber: null, dispatcher: null, problem: 'ACCIDENT', claimNumber: null });
    // Its driver is busy from now on, for whoever starts another one.
    expect((await send('post', '/check', { driverName: 'Sam Rivera' }, 200)).body.busy.length).toBeGreaterThan(0);
    await step(id, 'post', '/start', {}); expect((await get(`/${id}`)).recovery).toMatchObject({ status: 'FINDING', manager: 'Riley Stone' });
  });

  it.each([['a price', { price: '5000' }], ['the whole trip', { wholeMiles: '1000' }], ['a street as the place', { stoppedAt: '1200 O Street, Lincoln, NE' }], ['no place', { stoppedAt: '' }], ['a driver who can’t continue with no reason', { problem: 'DRIVER' }], ['an SSN', { note: 'SSN 123-45-6789' }], ['a status of its own', { status: 'FINISHED' }]] as [string, Row][])('refuses a report with %s and saves nothing', async (_what, over) => {
    await send('post', '/report', form(over), 400, 'manager'); expect((await get('?status=ALL')).total).toBe(0); expect(await told()).toEqual([]);
  });

  it('offers a team lead only their teams’ dispatchers, needs one, and refuses another team’s', async () => {
    const names = (options: Row) => (options.dispatchers as Row[]).map(one => one.name);
    const theirs = await get('/options', 'lead'), all = await get('/options', 'manager');
    expect(theirs).toMatchObject({ reader: true, needsDispatcher: true }); expect(names(theirs)).toEqual(['Riley Santos']); expect(all).toMatchObject({ needsDispatcher: false }); expect(names(all)).toEqual(['Harper Santos', 'Lee Santos', 'Riley Santos']);
    expect((await send('post', '/report', form({ dispatcherId: '' }), 400, 'lead')).body.message).toBe('Choose the dispatcher.'); await send('post', '/report', form({ dispatcherId: other }), 404, 'lead'); await send('post', '/report', form({ dispatcherId: randomUUID() }), 404, 'lead');
    expect((await get('?status=ALL')).total).toBe(0);
  });

  it('shows a team lead only recoveries whose dispatcher is in their team now, on the list, the page and in notes', async () => {
    const own = await report(), theirs = await report({ dispatcherId: other, loadNumber: '9' }), nobody = await report({ dispatcherId: '', loadNumber: '8' });
    const ids = async (key: Key, query = '') => (await get(query, key)).items.map((item: Row) => item.id);
    expect(await ids('lead')).toEqual([own.id]); expect((await get('', 'lead')).noTeam).toBe(false); expect((await get('', 'manager')).noTeam).toBe(false); expect((await get('', 'lead')).counts).toEqual({ OPEN: 1, FINISHED: 0, NOT_NEEDED: 0, ALL: 1 }); expect(await ids('manager')).toHaveLength(3); expect(await ids('safety')).toHaveLength(3);
    for (const id of [theirs.id, nobody.id, randomUUID()]) { await read(`/${id}`, 'lead', 404); await send('post', `/${id}/notes`, { note: 'Fictional' }, 404, 'lead'); }
    expect(await db.query(`SELECT 1 FROM load_recovery_events WHERE kind = 'NOTE'`)).toEqual([]);
    // It follows the dispatcher: into the team, out of it, and when the lead leads another one.
    await db.query(`UPDATE member_assignments SET "teamId" = $1 WHERE "memberId" = $2`, [red, other]); expect((await ids('lead')).sort()).toEqual([own.id, theirs.id].sort());
    await db.query(`UPDATE member_assignments SET "endedAt" = now() WHERE "memberId" = $1`, [mine]); expect(await ids('lead')).toEqual([theirs.id]); await read(`/${own.id}`, 'lead', 404);
    await db.query(`UPDATE teams SET "leadMemberId" = NULL`); expect(await get('', 'lead')).toMatchObject({ noTeam: true, items: [], total: 0 }); await read(`/${theirs.id}`, 'lead', 404); expect((await get('/options', 'lead')).dispatchers).toEqual([]);
    await db.query(`UPDATE teams SET "leadMemberId" = (SELECT id FROM dispatch_members WHERE "accountUserId" = $1) WHERE id = $2`, [users.lead.id, red]);
  });

  it('says a load may already be reported, with its number only to those who can open it, and never who is busy', async () => {
    const own = await report(), check = async (key: Key, over: Row = {}) => (await send('post', '/check', { driverName: 'Sam Rivera', truckNumber: '112', phone: '(202) 555-0119', loadNumber: ' 448812', mcId: northwind, ...over }, 200, key)).body;
    for (const key of ['manager', 'safety'] as Key[]) expect(await check(key)).toEqual({ reported: [{ id: own.id, numberLabel: own.numberLabel }], busy: [], elsewhere: false });
    expect(await check('lead', { dispatcherId: mine })).toMatchObject({ reported: [{ id: own.id }], elsewhere: false }); expect(await check('lead')).toEqual({ reported: [], busy: [], elsewhere: false });
    await send('patch', `/${own.id}`, { ...form({ dispatcherId: other, stoppedAt: undefined, origin: undefined, deliversTo: undefined }), version: 1 }, 200);
    expect(await check('lead', { dispatcherId: mine })).toEqual({ reported: [], busy: [], elsewhere: true });
    await send('post', '/check', { loadNumber: '448812', mcId: northwind, dispatcherId: other }, 404, 'lead');
    expect(await check('manager', { loadNumber: '1' })).toEqual({ reported: [], busy: [], elsewhere: false }); expect(await check('manager', { mcId: undefined })).toMatchObject({ reported: [] });
    await step(own.id, 'post', '/not-needed', { reason: 'Fixed' }); expect(await check('manager')).toMatchObject({ reported: [] });
  });

  /** Everything typed or worked out that no reader may get, wherever it is kept. */
  const PRIVATE = ['Truck stop, exit 401', '555-0119', '555-0127', '555-0151', 'Robin Cole', '777', '311100', '3111', '500000', 'Omaha', 'C-0013', 'Private words', 'agreedCents', 'wantsCents', 'priceCents', 'wholeMiles', 'milesDriven', 'payCents', 'phone', 'exactPlace', 'emptyMiles', 'Lee Park', 'askedCents', 'version', 'approvals', 'money'];

  it('answers readers from a fixed list of fields and steps, through every step of a recovery', async () => {
    const { id, driver } = await onTheWay({ problem: 'DRIVER', problemReason: 'HEALTH' });
    const agreed = { answer: 'AGREED', asked: '800', agreed: '500', agreedBy: 'Lee Park', answeredAt: '2026-01-02T08:00:00.000Z', askedAt: '2026-01-02T07:00:00.000Z' }; await step(id, 'patch', '/broker', agreed);
    // Its clearing is a step no reader sees: the list of steps below has no NOTE_CLEARED. Then the name is typed again, so it is there to leak.
    await send('post', `/${id}/broker/clear-name`, { reason: 'Private words' }, 200); await step(id, 'patch', '/broker', agreed);
    await send('post', `/${id}/notes`, { note: 'Private words' }, 200); await send('post', `/${id}/notes`, { note: 'Receiver opens at 6.', shared: true }, 200);
    // Only the pay of the recovery driver changes, then their truck.
    const change = { pay: '3111', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI' };
    await step(id, 'patch', `/drivers/${driver}/given`, { ...change, pay: '3112' }); await step(id, 'patch', `/drivers/${driver}/given`, { ...giving(), take: undefined, ...change, truckNumber: '208' });
    await step(id, 'post', `/drivers/${driver}/stopped`, { problem: 'DRIVER', problemReason: 'HOURS', stoppedAt: 'Des Moines, IA', miles: '200', pay: '1200' });
    await step(id, 'post', '/not-delivered', { reason: 'Private words' }); await step(id, 'post', '/put-back', { reason: 'Private words' });
    await step(id, 'post', '/carrier', { carrier: 'Granite Haul', price: '1600', phone: '(202) 555-0151', expectedAt: '2026-12-29T09:00', notOurs: true }); await step(id, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00' });
    const dispatch = await get(`/${id}`, 'manager'), lead = await get(`/${id}`, 'lead'), safety = await get(`/${id}`, 'safety');
    for (const page of [dispatch, lead, safety, await get('?status=ALL', 'manager'), await get('?status=ALL', 'safety')]) for (const word of PRIVATE) expect(JSON.stringify(page).replace(/"[0-9a-f-]{36}"|"\d{4}-\d\d-\d\dT[^"]*"/g, '')).not.toContain(word);
    expect(Object.keys(dispatch).sort()).toEqual(['events', 'reader', 'recovery']); expect(lead.recovery).toEqual(dispatch.recovery);
    // The list is a query of its own, so its fields are checked too; Safety's page has the two reasons more, and nothing else.
    const FIELDS = ['asked', 'broker', 'createdAt', 'createdBy', 'deliveredAt', 'deliversTo', 'deliveryDue', 'dispatcher', 'dispatcherRemoved', 'driverName', 'expectedAt', 'firstDrives', 'firstStopProblem', 'firstStoppedAt', 'givenKind', 'givenTo', 'givenTruck', 'id', 'late', 'loadNumber', 'manager', 'mc', 'note', 'number', 'numberLabel', 'origin', 'problem', 'status', 'stoppedAt', 'trailerNumber', 'truckNumber', 'truckType'].sort();
    expect(Object.keys(dispatch.recovery).sort()).toEqual(FIELDS); expect(Object.keys(safety.recovery).sort()).toEqual([...FIELDS, 'problemReason', 'firstStopReason'].sort());
    for (const key of READERS) expect([key, Object.keys((await get('?status=ALL', key)).items[0]).sort()]).toEqual([key, FIELDS]);
    expect(dispatch.recovery).toMatchObject({ status: 'AMOUNTS', givenTo: 'Granite Haul', givenKind: 'CARRIER', givenTruck: null, expectedAt: '2026-12-29T09:00', broker: 'Fictional Brokerage', deliveredAt: '2026-01-02T08:00', firstDrives: false });
    expect(dispatch.events.map((event: Row) => event.kind)).toEqual(['DELIVERED', 'CARRIER_GIVEN', 'PUT_BACK', 'NOT_DELIVERED', 'DRIVER_STOPPED', 'DRIVER_CHANGED', 'NOTE', 'LOAD_GIVEN', 'STARTED', 'REPORTED']);
    const find = (page: Row, kind: string) => (page.events as Row[]).find(event => event.kind === kind)!;
    expect(find(dispatch, 'NOTE')).toMatchObject({ body: 'Receiver opens at 6.', by: 'Riley Stone', own: false }); expect(find(dispatch, 'REPORTED')).toMatchObject({ own: true }); expect(find(lead, 'REPORTED')).toMatchObject({ own: false });
    // Why a driver can't go on is only Safety's.
    for (const word of ['HEALTH', 'HOURS', 'problemReason', 'firstStopReason']) for (const page of [dispatch, lead]) expect(JSON.stringify(page)).not.toContain(word);
    expect(safety.recovery).toMatchObject({ problem: 'DRIVER', problemReason: 'HEALTH' }); expect(find(safety, 'LOAD_GIVEN').driver).toBe('Jo Kim');
    // The ticks are for those who work on recoveries, and so is an event kept from when Safety was asked (until Dec 30, 2026).
    for (const page of [dispatch, lead, safety]) expect(find(page, 'LOAD_GIVEN').metadata).toEqual({});
    await db.query(`UPDATE load_recovery_events SET metadata = metadata || jsonb_build_object('safetyOk', true, 'safetyUserId', $2::text) WHERE "recoveryId" = $1 AND kind = 'LOAD_GIVEN'`, [id, users.director.id]);
    for (const key of ['manager', 'lead', 'safety'] as Key[]) expect(find(await get(`/${id}`, key), 'LOAD_GIVEN').metadata).toEqual({});
    expect(find(await get(`/${id}`, 'riley'), 'LOAD_GIVEN')).toMatchObject({ driver: 'Jo Kim', metadata: { truckNumber: '207' } });
    expect(find(safety, 'DRIVER_STOPPED').metadata).toEqual({ problem: 'DRIVER', reason: 'HOURS' }); expect(find(dispatch, 'DRIVER_STOPPED').metadata).toEqual({ problem: 'DRIVER' });
  });

  // Section 102 slice 2 (approved Dec 31, 2026): the view-only tick.
  const views = (viewAccess: Row[], status = 200, key: Key = 'it') => agents.admin.patch(`/api/users/${users[key].id}`).set(headers).send({ viewAccess }).expect(status);
  const RECOVERIES = { department: 'LOAD_RECOVERY', withFiles: false };
  const look = async (path: string, status = 200, key: Key = 'it') => (await agents[key].get(`/api/view/load-recoveries${path}`).set(headers).expect(status)).body;

  it('gives the view-only tick to a role without load recovery only, in the menu and in Security history, without files', async () => {
    for (const key of [...READERS, 'riley', 'gm', 'admin'] as Key[]) expect([key, (await views([RECOVERIES], 400, key)).body.message]).toEqual([key, key === 'admin' ? 'Administrators already see every department.' : 'Their role already includes that department.']);
    expect(await db.query('SELECT 1 FROM staff_view_access')).toEqual([]); expect(await db.query(`SELECT 1 FROM staff_security_events WHERE type = 'USER_VIEW_ACCESS_CHANGED'`)).toEqual([]);
    await look('', 403); await views([{ ...RECOVERIES, withFiles: true }]);
    const me = (await agents.it.get('/api/auth/me').set(headers).expect(200)).body;
    expect(me.viewAccess).toEqual([RECOVERIES]); expect(me.navigation).toContainEqual({ key: 'viewloadrecovery', href: '/view/load-recovery', label: 'Load recovery', section: 'Load recovery · view only' });
    expect(me.navigation.map((item: Row) => item.key)).not.toContain('loadrecovery'); expect(me.landingPage).toBe('/it/tasks');
    const list = (await agents.admin.get('/api/users').set(headers).expect(200)).body as Row[];
    expect(list.find(user => user.id === users.it.id)).toMatchObject({ viewAccess: [RECOVERIES], viewDepartments: ['DISPATCH', 'SAFETY', 'COMPANY_DOCS', 'LOAD_RECOVERY'] });
    // It opens the two view-only pages and nothing else: no list, page, report, check, note or choices of those who report and read them.
    const { id } = await report(); expect((await look('')).total).toBe(1);
    for (const path of ['', '/options', `/${id}`]) await read(path, 'it', 403);
    await send('post', '/report', form(), 403, 'it'); await send('post', '/check', { loadNumber: '448812', mcId: northwind }, 403, 'it'); await send('post', `/${id}/notes`, { note: 'Hello' }, 403, 'it');
    // Nobody reads through it by role, and taking it away works at once.
    for (const key of [...READERS, 'riley', 'gm', 'admin', 'emergency'] as Key[]) { await look('', 403, key); await look(`/${id}`, 403, key); }
    await look(`/${randomUUID()}`, 404); await views([]); await look('', 403); await look(`/${id}`, 403);
    const events: { metadata: Row }[] = await db.query(`SELECT metadata FROM staff_security_events WHERE "userId" = $1 AND type = 'USER_VIEW_ACCESS_CHANGED' ORDER BY "createdAt"`, [users.it.id]);
    expect(events.map(event => event.metadata)).toEqual([{ added: ['LOAD_RECOVERY'], removed: [], files: [], withFiles: [] }, { added: [], removed: ['LOAD_RECOVERY'], files: [], withFiles: [] }]);
  });

  it.each([['claims', '/insurance/claims'], ['viewer', '/view/load-recovery']] as [Key, string][])('takes the tick for %s, who lands on %s', async (key, lands) => {
    await report(); await views([RECOVERIES], 200, key); expect((await look('', 200, key)).total).toBe(1);
    expect((await agents[key].get('/api/auth/me').set(headers).expect(200)).body.landingPage).toBe(lands); await db.query('DELETE FROM staff_view_access');
  });

  it('counts a view-only tick left from an earlier role for nothing, so a team lead still reads only their team’s', async () => {
    const { id } = await report({ dispatcherId: other });
    for (const key of ['lead', 'manager'] as Key[]) {
      await db.query(`INSERT INTO staff_view_access ("userId", department, "withFiles") VALUES ($1, 'LOAD_RECOVERY', false)`, [users[key].id]);
      await look('', 403, key); await look(`/${id}`, 403, key);
      const me = (await agents[key].get('/api/auth/me').set(headers).expect(200)).body; expect(me.viewAccess).toEqual([]); expect(me.navigation.map((item: Row) => item.key)).not.toContain('viewloadrecovery');
    }
    expect((await get('?status=ALL', 'lead')).total).toBe(0); await read(`/${id}`, 'lead', 404);
    await db.query('DELETE FROM staff_view_access');
  });

  it('answers a viewer every team’s recoveries from a shorter list, with nothing anyone typed as a note or a reason', async () => {
    await views([RECOVERIES]);
    const { id, driver } = await onTheWay({ problem: 'DRIVER', problemReason: 'HEALTH', dispatcherId: other, note: 'Private words' });
    await step(id, 'patch', '/broker', { answer: 'AGREED', asked: '800', agreed: '500', agreedBy: 'Lee Park', answeredAt: '2026-01-02T08:00:00.000Z', askedAt: '2026-01-02T07:00:00.000Z' });
    await send('post', `/${id}/notes`, { note: 'Private words' }, 200); await send('post', `/${id}/notes`, { note: 'Receiver opens at 6.', shared: true }, 200); await send('post', `/${id}/notes`, { note: 'Private words too' }, 200, 'manager');
    // Edit details: only what they never see, then with the trailer too.
    const details = form({ problem: 'DRIVER', problemReason: 'HOURS', dispatcherId: other, note: 'Private words', phone: '(202) 555-0120', exactPlace: 'Private place', stoppedAt: undefined, origin: undefined, deliversTo: undefined });
    await step(id, 'patch', '', details); const steps = async () => (await look(`/${id}`)).events.map((event: Row) => event.kind); expect(await steps()).not.toContain('DETAILS_CHANGED'); expect((await get(`/${id}`, 'manager')).events[0].kind).toBe('DETAILS_CHANGED');
    await step(id, 'patch', '', { ...details, trailerNumber: 'T-15' }); expect((await steps())[0]).toBe('DETAILS_CHANGED');
    const change = { pay: '3111', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI' };
    await step(id, 'patch', `/drivers/${driver}/given`, { ...change, pay: '3112' }); await step(id, 'patch', `/drivers/${driver}/given`, { ...change, pay: '3112', phone: '(202) 555-0128' });
    await step(id, 'post', `/drivers/${driver}/stopped`, { problem: 'DRIVER', problemReason: 'HOURS', stoppedAt: 'Des Moines, IA', miles: '200', pay: '1200' });
    await step(id, 'post', '/not-delivered', { reason: 'Private words' }); await step(id, 'post', '/put-back', { reason: 'Private words' });
    await step(id, 'post', '/carrier', { carrier: 'Granite Haul', price: '1600', phone: '(202) 555-0151', expectedAt: '2026-12-29T09:00', notOurs: true }); await step(id, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00' });
    const page = await look(`/${id}`), list = await look('?status=ALL');
    for (const answer of [page, list]) { const text = JSON.stringify(answer).replace(/"[0-9a-f-]{36}"|"\d{4}-\d\d-\d\dT[^"]*"/g, ''); for (const word of [...PRIVATE, 'Receiver opens', 'HEALTH', 'HOURS', 'eason', 'NOTE', '"note"', '"body"', 'asked']) expect(text).not.toContain(word); }
    const FIELDS = ['broker', 'createdAt', 'createdBy', 'deliveredAt', 'deliversTo', 'deliveryDue', 'dispatcher', 'dispatcherRemoved', 'driverName', 'expectedAt', 'firstDrives', 'firstStopProblem', 'firstStoppedAt', 'givenKind', 'givenTo', 'givenTruck', 'id', 'late', 'loadNumber', 'manager', 'mc', 'number', 'numberLabel', 'origin', 'problem', 'status', 'stoppedAt', 'trailerNumber', 'truckNumber', 'truckType'];
    expect(Object.keys(page).sort()).toEqual(['events', 'reader', 'recovery']); expect(Object.keys(page.recovery).sort()).toEqual(FIELDS); expect(Object.keys(list.items[0]).sort()).toEqual(FIELDS);
    expect(Object.keys(list).sort()).toEqual(['counts', 'items', 'page', 'pageCount', 'pageSize', 'reader', 'total']);
    expect(page.recovery).toMatchObject({ status: 'AMOUNTS', problem: 'DRIVER', givenTo: 'Granite Haul', dispatcher: 'Harper Santos', manager: 'Riley Stone', createdBy: 'Avery Quinn' });
    // The pay-only and phone-only changes aren't steps here, and neither are the notes.
    expect(page.events.map((event: Row) => event.kind)).toEqual(['DELIVERED', 'CARRIER_GIVEN', 'PUT_BACK', 'NOT_DELIVERED', 'DRIVER_STOPPED', 'DETAILS_CHANGED', 'LOAD_GIVEN', 'STARTED', 'REPORTED']);
    for (const event of page.events) expect(Object.keys(event).sort()).toEqual(['by', 'createdAt', 'driver', 'id', 'kind', 'metadata', 'own']);
    expect(page.events.find((event: Row) => event.kind === 'DRIVER_STOPPED').metadata).toEqual({ problem: 'DRIVER' });
    // A search never finds what isn't shown: a driver who was only asked.
    expect((await look('?status=ALL&search=Robin')).total).toBe(0); expect((await look('?status=ALL&search=448812')).total).toBe(1);
    await views([]);
  });

  it('refuses to roll the view-only tick back while anyone has it, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'ViewLoadRecovery1794100000000', previous = names[names.indexOf(mine) - 1];
    await views([RECOVERIES]); await undoTo(db, mine); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await views([]); await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await expect(db.query(`INSERT INTO staff_view_access ("userId", department, "withFiles") VALUES ($1, 'LOAD_RECOVERY', false)`, [users.it.id])).rejects.toThrow('staff_view_access_department_check');
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db)); await views([RECOVERIES]); await views([]);
  });

  it('keeps a claim number a recovery manager linked from every reader', async () => {
    const { id } = await report({ problem: 'ACCIDENT' }), details = form({ problem: 'ACCIDENT', claimNumber: 'C-0013', stoppedAt: undefined, origin: undefined, deliversTo: undefined });
    await step(id, 'patch', '', details); expect((await get(`/${id}`)).recovery.claimNumber).toBe('C-0013');
    for (const key of READERS) for (const path of ['', `/${id}`]) expect(JSON.stringify(await get(path, key))).not.toMatch(/C-0013|claimNumber/);
  });

  it('shows Safety a reason only on the stop it belongs to, when the first driver stopped more than once', async () => {
    const { id } = await report(); await step(id, 'post', '/start', {}); await step(id, 'patch', '/price-miles', START);
    const again = async (over: Row) => { await step(id, 'post', '/first-continues', { expectedAt: '2026-12-29T09:00', truckNumber: '112', truckType: 'SEMI', hoursOk: true, brokerOk: true }); await step(id, 'post', '/first-stopped', { stoppedAt: 'Des Moines, IA', ...over }); };
    const stops = async (key: Key) => (await get(`/${id}`, key)).events.filter((event: Row) => event.kind === 'FIRST_STOPPED_AGAIN').map((event: Row) => event.metadata);
    await again({ problem: 'DRIVER', problemReason: 'HOURS', miles: '600' }); expect(await stops('safety')).toEqual([{ problem: 'DRIVER', reason: 'HOURS' }]);
    await again({ problem: 'DRIVER', problemReason: 'HEALTH', miles: '700' }); expect(await stops('safety')).toEqual([{ problem: 'DRIVER', reason: 'HEALTH' }, { problem: 'DRIVER' }]);
    expect(await stops('manager')).toEqual([{ problem: 'DRIVER' }, { problem: 'DRIVER' }]);
    await again({ problem: 'TRUCK', miles: '800' }); expect(await stops('safety')).toEqual([{ problem: 'TRUCK' }, { problem: 'DRIVER' }, { problem: 'DRIVER' }]);
  });

  it('refuses one person’s 21st report in an hour, counting only those that were saved', async () => {
    await send('post', '/report', form({ stoppedAt: '' }), 400, 'lead'); await send('post', '/report', form({ dispatcherId: other }), 404, 'lead'); await send('post', '/report', form({ mcId: randomUUID() }), 400, 'lead');
    for (let made = 0; made < 20; made++) await report({ loadNumber: String(made) }, 'lead');
    for (let tries = 0; tries < 2; tries++) expect((await send('post', '/report', form(), 429, 'lead')).body.message).toBe('You have sent many reports. Call a recovery manager.');
    expect((await get('?status=ALL')).total).toBe(20); expect(await told()).toHaveLength(20); await report({}, 'manager');
  });

  it('sends a report to the linked group instead of its managers', async () => {
    await db.query(`INSERT INTO telegram_groups ("chatId", purpose, "linkedBy", "helpOn") VALUES ('-9811', 'LOAD_RECOVERY', $1, false)`, [users.admin.id]);
    await report(); expect(await db.query('SELECT kind FROM telegram_group_deliveries')).toEqual([{ kind: 'LR_NEW' }]); expect(await told()).toEqual([]);
  });

  it('never answers a step it doesn’t know, or one about the amounts', async () => {
    const { id } = await report(), kinds: { kind: string }[] = await db.query(`SELECT unnest(regexp_matches(pg_get_constraintdef(oid), '''([A-Z_]+)''', 'g')) AS kind FROM pg_constraint WHERE conrelid = 'load_recovery_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%REPORTED%'`);
    expect(kinds.length).toBeGreaterThan(20);
    for (const { kind } of kinds) if (kind !== 'REPORTED') await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind, body, metadata) VALUES ($1, $2, 'Private words', '{"agreedCents": 311100, "fields": ["agreedCents"]}')`, [id, kind]);
    for (const key of READERS) {
      const page = await get(`/${id}`, key); for (const word of ['Private words', '311100', 'agreedCents']) expect(JSON.stringify(page)).not.toContain(word);
      expect(page.events.map((event: Row) => event.kind).filter((kind: string) => /AMOUNTS|BROKER|APPROVED|REOPENED|TOLD|ASKED|ANSWER|PRICE/.test(kind))).toEqual([]);
    }
    await views([RECOVERIES]); const viewed = await look(`/${id}`); await views([]);
    for (const word of ['Private words', '311100', 'agreedCents', 'fields']) expect(JSON.stringify(viewed)).not.toContain(word);
    expect(viewed.events.map((event: Row) => event.kind).filter((kind: string) => /NOTE$|NOTE_|DETAILS|AMOUNTS|BROKER|APPROVED|REOPENED|TOLD|ASKED|ANSWER|PRICE/.test(kind))).toEqual([]);
  });

  it('shows how many were asked but not who, and finds nobody by it', async () => {
    const { id, driver } = await onTheWay(); const found = async (search: string, key: Key = 'manager') => (await get(`?status=ALL&search=${encodeURIComponent(search)}`, key)).total;
    expect((await get('', 'manager')).items[0]).toMatchObject({ givenTo: 'Jo Kim', givenTruck: '207', asked: 1 });
    for (const search of ['Sam Riv', '112', 'Jo Kim', '207', '448812', 'fictional brok', 'LR-']) expect([search, await found(search)]).toEqual([search, 1]);
    for (const search of ['Robin', '777', '%', 'Omaha', 'Northwind']) expect([search, await found(search)]).toEqual([search, 0]);
    expect(await found('Robin', 'riley')).toBe(1);
    // Once Jo has stopped, Jo is no longer the driver with the load.
    await step(id, 'post', `/drivers/${driver}/stopped`, { problem: 'TRUCK', stoppedAt: 'Des Moines, IA', miles: '200', pay: '1200' }); expect(await found('Jo Kim')).toBe(0); expect(await found('Jo Kim', 'riley')).toBe(1);
  });

  it('adds a reader’s note, which everyone sees, and hides one that was cleared with its reason', async () => {
    const { id } = await report(); await send('post', `/${id}/notes`, { note: 'Driver is at the hotel' }, 200, 'safety'); expect(await version(id)).toBe(1);
    for (const key of ['manager', 'lead', 'director'] as Key[]) expect((await get(`/${id}`, key)).events[0]).toMatchObject({ kind: 'NOTE', body: 'Driver is at the hotel', by: 'Toni West' });
    await send('post', `/${id}/notes`, { note: 'SSN 123-45-6789' }, 400, 'safety');
    const [note] = (await get(`/${id}`)).events; await send('post', `/${id}/notes/clear`, { eventId: note.id, reason: 'Private words' }, 200);
    const seen = (await get(`/${id}`, 'manager')).events[0]; expect(seen).toMatchObject({ body: null, clearedBy: 'Riley Stone' }); expect(JSON.stringify(seen)).not.toMatch(/Private|hotel/);
    await step(id, 'post', '/not-needed', { reason: 'Private words' }); await send('post', `/${id}/notes`, { note: 'Thank you' }, 200, 'lead');
  });

  it('tells the Load recovery group, or its managers while none is linked, once for each step and never when it was refused', async () => {
    const { id } = await onTheWay(), rows = async () => (await told()).map(row => [row.kind, row.recipientId]);
    expect(await rows()).toEqual([['LR_NEW', users.riley.id]]);
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 1 }, 409); expect(await told()).toHaveLength(1);
    await step(id, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00' }); await step(id, 'post', '/put-back', { reason: 'A mistake' }); await step(id, 'post', '/not-delivered', { reason: 'Lost', miles: '100', pay: '600' });
    expect((await rows()).map(([kind]) => kind)).toEqual(['LR_NEW', 'LR_DELIVERED', 'LR_NOT_DELIVERED']); expect((await told()).every(row => row.referenceId === id)).toBe(true);
    const { stoppedAt, origin, deliversTo, ...rest } = form({ loadNumber: '5' });
    const started = (await send('post', '', { ...rest, stoppedAt, origin, deliversTo }, 201, 'gm')).body; expect((await told()).at(-1)).toMatchObject({ kind: 'LR_NEW', referenceId: started.id });
  });

  it('counts new reports and amounts to approve beside the menu, only for those who work on them', async () => {
    const count = async (key: Key) => (await agents[key].get('/api/workspace/counts').set(headers).expect(200)).body.navigation.loadrecovery;
    await report(); await onTheWay({ loadNumber: '2' }); expect(await count('riley')).toBe(1);
    const { id } = await onTheWay({ loadNumber: '3' }); await step(id, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00' });
    for (const key of ['riley', 'gm', 'admin'] as Key[]) expect(await count(key)).toBe(2);
    for (const key of ['emergency', ...READERS] as Key[]) expect(await count(key)).toBeUndefined();
  });

  it('keeps a reader’s reads working after a dispatcher’s record was removed, and out of a team lead’s', async () => {
    const { id } = await report(); await db.query(`UPDATE load_recoveries SET "dispatcherId" = NULL, "dispatcherRemoved" = true WHERE id = $1`, [id]);
    expect((await get(`/${id}`, 'manager')).recovery).toMatchObject({ dispatcher: null, dispatcherRemoved: true }); await read(`/${id}`, 'lead', 404);
  });
});
