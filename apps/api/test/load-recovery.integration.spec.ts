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
import { knownNames } from '../src/modules/it/co-driver';
import { LoadRecoveryModule } from '../src/modules/load-recovery/load-recovery.module';
import { itRequestOpen } from '../src/modules/updates/groups';
import { deleteMember, KNOWN_REFERENCES } from '../src/modules/retention/delete';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { expectRefusalSpendsNothing, expectStaleVersion } from './contracts';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'riley' | 'gm' | 'admin' | 'emergency' | 'manager' | 'safety' | 'lead' | 'it' | 'viewer' | 'claims';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIGRATION = 'LoadRecovery1794000000000';

// Section 98 slice 1a (approved Dec 28, 2026). Fictional people, companies and numbers only.
integration('Load recovery (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, northwind: string, lakeside: string, dispatcher: string;
  const password = randomBytes(24).toString('base64url');
  const users = {} as Record<Key, User>, agents = {} as Record<Key, Agent>;
  const PEOPLE: Record<Key, [Role, string, string]> = { riley: [Role.RECOVERY_MANAGER, 'Riley', 'Stone'], gm: [Role.GENERAL_MANAGER, 'Gale', 'Marsh'], admin: [Role.SYSTEM_ADMIN, 'Alex', 'Reed'],
    emergency: [Role.SYSTEM_ADMIN, 'Emery', 'Spare'], manager: [Role.DISPATCHER_MANAGER, 'Avery', 'Quinn'], safety: [Role.SAFETY_MANAGER, 'Morgan', 'Hale'], lead: [Role.TEAM_LEAD, 'Lee', 'Ford'],
    it: [Role.IT_SPECIALIST, 'Ira', 'Tate'], viewer: [Role.VIEWER, 'Vic', 'Wells'], claims: [Role.INSURANCE_CLAIMS_MANAGER, 'Drew', 'Sutton'] };
  const keys = Object.keys(PEOPLE) as Key[];
  const form = (over: Row = {}): Row => ({ driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', trailerNumber: 'T-14', phone: '(202) 555-0119', mcId: northwind, dispatcherId: dispatcher, problem: 'TRUCK',
    note: 'Trailer axle failed. The load is fine.', exactPlace: 'Truck stop, I-80 exit 401', loadNumber: '448812', broker: 'Fictional Brokerage', deliveryDue: '2026-12-29T08:00', ...over });
  const places = { stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL' };
  const send = (method: 'post' | 'patch', path: string, body: Row, status: number, key: Key = 'riley') => agents[key][method](`/api/load-recoveries${path}`).set(headers).send(body).expect(status);
  const get = async (path: string, key: Key = 'riley') => (await agents[key].get(`/api/load-recoveries${path}`).set(headers).expect(200)).body;
  const start = async (over: Row = {}, key: Key = 'riley') => (await send('post', '', { ...form(), ...places, ...over }, 201, key)).body as { id: string; numberLabel: string };
  /** A report nobody started, as slice 4 will make: New, with no recovery manager. */
  const reported = async (over: Row = {}) => { const { id, numberLabel } = await start(over); await db.query(`UPDATE load_recoveries SET status = 'NEW', "managerId" = NULL WHERE id = $1`, [id]); return { id, numberLabel }; };
  /** A 409 that leaves the page and its drivers as they were. */
  const refused = (id: string, method: 'post' | 'patch', path: string, body: Row, key: Key = 'riley') => expectRefusalSpendsNothing(() => agents[key][method](`/api/load-recoveries/${id}${path}`).set(headers).send(body), 409,
    { page: () => get(`/${id}`), drivers: () => db.query(`SELECT * FROM load_recovery_drivers WHERE "recoveryId" = $1 ORDER BY id`, [id]) });
  /** A 400 in these words that leaves the page as it was. */
  const refused400 = async (id: string, method: 'post' | 'patch', path: string, body: Row, words: string) => {
    const before = await get(`/${id}`); expect(JSON.stringify((await send(method, `/${id}${path}`, body, 400)).body.message)).toContain(words); expect(await get(`/${id}`)).toEqual(before);
  };
  // Slice 2a: Sam drove 500 of 1,000 miles for $5,000; Jo Kim, asked by phone, wants $3,000 for the rest.
  const trip = (over: Row = {}): Row => ({ price: '$5,000.00', wholeMiles: '1,000', milesDriven: '500', ...places, ...over });
  const jo = (over: Row = {}): Row => ({ driverName: 'Jo Kim', truckNumber: '207', truckType: 'SEMI', mcId: lakeside, phone: '(202) 555-0127', place: 'Omaha, NE', emptyMiles: '80', answer: 'YES', pay: '3000', ...over });
  const giving = (over: Row = {}): Row => ({ take: 'OWN', pay: '3000', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', hoursOk: true, brokerOk: true, ...over });
  /** A recovery with its price and miles, and Jo asked. */
  const asked = async (over: Row = {}) => { const { id } = await start(); await send('patch', `/${id}/price-miles`, { ...trip(), version: 1 }, 200); return { id, driver: (await send('post', `/${id}/drivers`, { ...jo(over), version: 2 }, 200)).body.driverId as string }; };
  const given = async (over: Row = {}) => { const made = await asked(); await send('post', `/${made.id}/drivers/${made.driver}/give`, { ...giving(over), version: 3 }, 200); return made; };
  const version = async (id: string) => (await get(`/${id}`)).recovery.version as number;

  // Slice 2b. Jo has the load at version 4: 500 miles left of 1,000, for $3,000.
  const stop = (over: Row = {}): Row => ({ problem: 'TRUCK', stoppedAt: 'Des Moines, IA', miles: '200', pay: '1200', ...over });
  const carrying = (over: Row = {}): Row => ({ carrier: 'Granite Haul', price: '1600', phone: '(202) 555-0166', expectedAt: '2026-12-29T09:00', notOurs: true, ...over });
  const going = (over: Row = {}): Row => ({ expectedAt: '2026-12-29T07:00', truckNumber: '112', truckType: 'SEMI', hoursOk: true, ...over });
  const kinds = async (id: string) => (await get(`/${id}`)).events.map((event: Row) => event.kind);

  // Slice 3a. The rules sheet's first examples: parking, and a tow the company pays.
  const PARKING = { kind: 'PARKING', amount: '60', who: 'FIRST' }, TOW = { kind: 'TOW', amount: '600', who: 'COMPANY', reason: 'Company trailer’s axle failed' };
  const NOT_ASKED = { answer: 'NOT_ASKED' }, AGREED = { answer: 'AGREED', asked: '800', agreed: '500', agreedBy: 'Lee Park', answeredAt: '2026-01-02T16:10:00.000Z' };
  /** Edit amounts with Jo at 500 miles of the 1,000, and nothing else. */
  const amounts = (jo: string | null, over: Row = {}, terms: Row = {}): Row => ({ price: '5000', wholeMiles: '1000', milesDriven: '500', drivers: jo ? [{ id: jo, pay: '3000', emptyMiles: '80', emptyRate: '5', ...terms }] : [], costs: [], choices: [], broker: NOT_ASKED, ...over });
  const save = async (id: string, body: Row, status = 200) => send('patch', `/${id}/amounts`, { ...body, version: await version(id) }, status);
  const money = async (id: string) => (await get(`/${id}`)).money;
  const gets = (worked: { amounts: { people: { getsCents: number }[] } }) => worked.amounts.people.map(one => one.getsCents);
  const history = async (id: string, kind = 'AMOUNTS_CHANGED') => (await get(`/${id}`)).events.filter((event: Row) => event.kind === kind);

  beforeAll(async () => {
    env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, LoadRecoveryModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
    // The people sign in once; each test clears only the recoveries.
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, dispatch_members, load_recoveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const key of keys) {
      const [role, firstName, lastName] = PEOPLE[key];
      users[key] = await db.getRepository(User).save({ firstName, lastName, email: `lr.${key}@example.test`, role, status: UserStatus.ACTIVE, emergency: key === 'emergency', passwordHash });
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    [{ id: northwind }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    [{ id: lakeside }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Lakeside Carriers', 'lakeside carriers') RETURNING id`);
  }, 30000);
  beforeEach(async () => {
    // Deleted, not truncated: a truncate rewrites every table it reaches, about a second for each of these short tests.
    await db.query(`UPDATE load_recoveries SET "stoppedDriverId" = NULL`); for (const table of ['load_recovery_told', 'load_recovery_approvals', 'load_recovery_events', 'load_recovery_choices', 'load_recovery_costs', 'load_recovery_drivers', 'load_recoveries', 'dispatch_members']) await db.query(`DELETE FROM ${table}`);
    [{ id: dispatcher }] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt") VALUES ('Riley', 'Santos', now()) RETURNING id`);
  });
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close();
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE load_recoveries, dispatch_members, mcs, users CASCADE'); await db.destroy(); }
  });

  it('starts one directly: numbered, in Finding a driver, with whoever started it as its recovery manager', async () => {
    const { id, numberLabel } = await start({ truckNumber: 'Truck #112', stoppedAt: ' lincoln ,ne', deliversTo: '60601' });
    expect(numberLabel).toMatch(/^LR-\d{4,}$/);
    const page = await get(`/${id}`);
    expect(page.recovery).toMatchObject({ numberLabel, status: 'FINDING', driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', trailerNumber: 'T-14', stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: '60601',
      mc: 'Northwind Freight', dispatcher: 'Riley Santos', manager: 'Riley Stone', loadNumber: '448812', deliveryDue: '2026-12-29T08:00', problemReason: null, version: 1 });
    expect(page).toMatchObject({ mine: true, warnings: { reported: [], busy: [] } });
    expect(page.events).toEqual([expect.objectContaining({ kind: 'STARTED_DIRECT', by: 'Riley Stone', body: null })]);
    expect((await get(`/${(await start({ stoppedAt: 'McAllen, tx', deliversTo: 'coeur d’alene, id' })).id}`)).recovery).toMatchObject({ stoppedAt: 'McAllen, TX', deliversTo: "Coeur D'alene, ID" });
  });

  it('keeps the due time as it was typed, whatever the time zone of the server or the database', async () => {
    const { id } = await start({ deliveryDue: '2026-07-04T23:30' });
    await db.transaction(async em => {
      await em.query(`SET LOCAL TIME ZONE 'Asia/Bishkek'`);
      expect((await em.query(`SELECT to_char("deliveryDue", 'YYYY-MM-DD HH24:MI') AS due FROM load_recoveries WHERE id = $1`, [id]))[0].due).toBe('2026-07-04 23:30');
    });
    expect((await get(`/${id}`)).recovery.deliveryDue).toBe('2026-07-04T23:30');
  });

  it.each([
    ['a street as the place', { stoppedAt: '1200 O Street, Lincoln, NE' }, 'Type a city and state, or a ZIP'], ['a city with no state', { stoppedAt: 'Lincoln' }, 'Type a city and state'], ['a state that isn’t one', { origin: 'Lincoln, ZZ' }, 'Type a city and state'],
    ['a link as a place', { deliversTo: 'https://example.test, NE' }, 'Type a city and state'], ['a ZIP of 4 digits', { stoppedAt: '6850' }, 'Type a city and state'], ['no place', { stoppedAt: undefined }, 'Type a city and state'],
    ['no name', { driverName: ' ' }, 'Type the driver’s name'], ['a phone in the name', { driverName: 'Sam 202-555-0119' }, 'Type the driver’s name'],
    ['no load number', { loadNumber: undefined }, 'Type the load number.'], ['an empty load number', { loadNumber: ' ' }, 'Type the load number.'],
    ['a truck number too long', { truckNumber: '12345678901' }, 'Type the truck number'], ['a truck with spaces', { truckNumber: '112 red' }, 'Type the truck number'], ['a trailer in the wrong form', { trailerNumber: 'T/14' }, 'A trailer number'],
    ['a phone of 5 digits', { phone: '55501' }, '7 to 15 digits'], ['no truck type', { truckType: undefined }, 'Choose the truck type.'], ['no MC', { mcId: '' }, 'Choose the MC.'],
    ['a driver who can’t continue with no reason', { problem: 'DRIVER' }, 'Choose why the driver can’t continue.'], ['a day that doesn’t exist', { deliveryDue: '2026-02-30T08:00' }, 'Enter the day and time'],
    ['a claim number in the wrong form', { problem: 'ACCIDENT', claimNumber: '13' }, 'looks like C-0013'], ['an SSN in the note', { note: 'SSN 123-45-6789' }, 'Remove the Social Security number'],
    ['a price as a bare number', { price: 5000 }, 'Type the price in dollars'], ['a price with a decimal comma', { price: '5,00' }, 'Type the price in dollars'], ['a price of nothing', { price: '0' }, 'Type the price in dollars'], ['half a mile', { wholeMiles: '1000.5' }, 'whole miles'],
    ['the miles driven, which Price and miles asks', { milesDriven: '500' }, 'should not exist'],
  ] as [string, Row, string][])('refuses %s and saves nothing', async (_what, over, words) => {
    expect(JSON.stringify((await send('post', '', { ...form(), ...places, ...over }, 400)).body.message)).toContain(words);
    expect((await get('?status=ALL')).total).toBe(0);
  });

  it('takes only an MC and a dispatcher from the lists', async () => {
    const [archived] = await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ('Old Example Freight', $1, now()) RETURNING id`, [randomUUID()]);
    const [support] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt", position) VALUES ('Sky', 'Example', now(), 'SUPPORT') RETURNING id`);
    const [accounts] = await db.query(`INSERT INTO mcs (name, "nameKey", "accountsOnly") VALUES ('Accounts Example Freight', $1, true) RETURNING id`, [randomUUID()]);
    const [left] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt", status, "leftAt") VALUES ('Lou', 'Example', now(), 'LEFT', now()) RETURNING id`);
    const { id: kept } = await start();
    for (const mc of [archived, accounts]) await refused400(kept, 'post', '/drivers', { ...jo({ mcId: mc.id }), version: 1 }, 'Choose an MC');
    for (const over of [{ mcId: archived.id }, { mcId: accounts.id }, { dispatcherId: support.id }, { dispatcherId: left.id }]) {
      await send('post', '', { ...form(over), ...places }, 400);
      await send('patch', `/${kept}`, { ...form(over), version: 1 }, 400);
    }
    expect((await get('?status=ALL')).total).toBe(1);
    const options = await get('/options');
    expect(options.mcs.map((mc: Row) => mc.name)).toEqual(['Lakeside Carriers', 'Northwind Freight']);
    expect(options.dispatchers).toEqual([{ id: dispatcher, name: 'Riley Santos' }]);
    // A recovery keeps its own MC after the MC was archived, and its dispatcher after they left.
    const id = kept; await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [dispatcher]); await db.query(`UPDATE mcs SET "archivedAt" = now() WHERE id = $1`, [northwind]);
    try { await send('patch', `/${id}`, { ...form({ broker: 'Harbor Brokerage' }), version: 1 }, 200); } finally { await db.query(`UPDATE mcs SET "archivedAt" = NULL WHERE id = $1`, [northwind]); }
    // So does a driver asked: their answer can still be recorded.
    const driver = (await send('post', `/${id}/drivers`, { ...jo({ answer: 'WAITING' }), version: 2 }, 200)).body.driverId; await db.query(`UPDATE mcs SET "archivedAt" = now() WHERE id = $1`, [lakeside]);
    try { await send('patch', `/${id}/drivers/${driver}`, { ...jo(), version: 3 }, 200); } finally { await db.query(`UPDATE mcs SET "archivedAt" = NULL WHERE id = $1`, [lakeside]); }
  });

  it('refuses an SSN in every typed text, and answers 404 for a recovery that isn’t there', async () => {
    const { id } = await start(); await send('post', `/${id}/notes`, { note: 'Fictional' }, 200);
    const before = await get(`/${id}`), ssn = 'Fictional 123-45-6789';
    for (const [path, body] of [['notes', { note: ssn, shared: true }], ['not-needed', { version: 1, reason: ssn }], ['not-delivered', { version: 1, reason: ssn }], ['reopen', { version: 1, reason: ssn }], [`costs/${id}/clear-name`, { reason: ssn }], ['broker/clear-name', { reason: ssn }], ['notes/clear', { eventId: before.events[0].id, reason: ssn }]] as [string, Row][]) await send('post', `/${id}/${path}`, body, 400);
    for (const field of ['exactPlace', 'broker', 'loadNumber', 'note']) await send('patch', `/${id}`, { ...form({ [field]: ssn }), version: 1 }, 400);
    expect(await get(`/${id}`)).toEqual(before);
    const missing = randomUUID();
    await agents.riley.get(`/api/load-recoveries/${missing}`).set(headers).expect(404);
    await send('patch', `/${missing}`, { ...form(), version: 1 }, 404);
    for (const [path, body] of [['start', { version: 1 }], ['manager', { version: 1 }], ['not-needed', { version: 1, reason: 'Fixed' }], ['approve', { version: 1 }], ['reopen', { version: 1, reason: 'Late bill' }], ['told', { approvalId: missing, driverId: missing, toldAt: '2026-01-02T16:10:00.000Z', how: 'PHONE', toldVersion: 0 }], [`costs/${missing}/clear-name`, { reason: 'A name' }], ['broker/clear-name', { reason: 'A name' }], ['calculate', {}], ['drivers', { ...jo(), version: 1 }], ['delivered', { version: 1, deliveredAt: '2026-01-02T08:00' }], ['not-delivered', { version: 1, reason: 'Lost' }], ['notes', { note: 'Fictional' }], ['notes/clear', { reason: 'Wrong' }], [`drivers/${missing}/stopped`, { ...stop(), version: 1 }], [`drivers/${missing}/did-not-go`, { version: 1, reason: 'No' }], ['first-continues', { ...going(), version: 1 }], ['first-stopped', { ...stop({ pay: undefined }), version: 1 }], ['carrier', { ...carrying(), version: 1 }], ['put-back', { version: 1, reason: 'No' }], ['amounts/calculate', { ...amounts(null), version: 1 }]] as [string, Row][]) await send('post', `/${missing}/${path}`, body, 404);
    await send('patch', `/${missing}/amounts`, { ...amounts(null), version: 1 }, 404); await send('patch', `/${missing}/broker`, { ...AGREED, version: 1 }, 404);
  });

  it('lets recovery managers, the GM and administrators in, and refuses everyone else and the emergency administrator on every read and change', async () => {
    const { id } = await start();
    for (const key of ['riley', 'gm', 'admin'] as Key[]) {
      await get('', key); await get(`/${id}`, key); await get('/options', key);
      await send('post', `/${id}/notes`, { note: 'Fictional note' }, 200, key);
      await agents[key].get('/api/access/loadrecovery').set(headers).expect(200);
    }
    const [{ events }] = await db.query(`SELECT count(*)::int AS events FROM load_recovery_events`);
    for (const key of ['emergency', 'manager', 'safety', 'lead', 'it', 'viewer', 'claims'] as Key[]) {
      // Dispatch, team leads and Safety read it their own way and add notes (load-recovery-readers.integration.spec.ts); nothing else.
      const reads = ['manager', 'safety', 'lead'].includes(key);
      if (!reads) { for (const path of ['', '/options', `/${id}`]) await agents[key].get(`/api/load-recoveries${path}`).set(headers).expect(403); await send('post', '/check', {}, 403, key); await send('post', `/${id}/notes`, { note: 'No' }, 403, key); await send('post', '/report', { ...form(), stoppedAt: 'Lincoln, NE' }, 403, key); await agents[key].get('/api/access/loadrecovery').set(headers).expect(403); }
      for (const [path, body] of [['', { ...form(), ...places }], [`/${id}/start`, { version: 1 }], [`/${id}/manager`, { version: 1 }], [`/${id}/not-needed`, { version: 1, reason: 'No' }], 
        [`/${id}/notes/clear`, { reason: 'No' }], [`/${id}/approve`, { version: 1 }], [`/${id}/reopen`, { version: 1, reason: 'No' }], [`/${id}/told`, { approvalId: id, driverId: id, toldAt: '2026-01-02T16:10:00.000Z', how: 'PHONE' }], [`/${id}/costs/${id}/clear-name`, { reason: 'No' }], [`/${id}/broker/clear-name`, { reason: 'No' }], [`/${id}/calculate`, {}], [`/${id}/amounts/calculate`, { ...amounts(null), version: 1 }], [`/${id}/drivers`, { ...jo(), version: 1 }], [`/${id}/drivers/${id}/remove`, { version: 1 }], [`/${id}/drivers/${id}/give`, { ...giving(), version: 1 }],
        [`/${id}/delivered`, { version: 1, deliveredAt: '2026-01-02T08:00' }], [`/${id}/not-delivered`, { version: 1, reason: 'No' }], [`/${id}/drivers/${id}/stopped`, { ...stop(), version: 1 }], [`/${id}/drivers/${id}/did-not-go`, { version: 1, reason: 'No' }], [`/${id}/first-continues`, { ...going(), version: 1 }], [`/${id}/first-stopped`, { ...stop({ pay: undefined }), version: 1 }], [`/${id}/carrier`, { ...carrying(), version: 1 }], [`/${id}/put-back`, { version: 1, reason: 'No' }]] as [string, Row][]) await send('post', path, body, 403, key);
      for (const [path, body] of [['', form()], ['/price-miles', trip()], [`/drivers/${id}`, jo()], [`/drivers/${id}/given`, { ...giving(), take: undefined, phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI' }], ['/first-continues', going()], [`/drivers/${id}/carrier`, carrying()], ['/amounts', amounts(null)], ['/broker', NOT_ASKED]] as [string, Row][]) await send('patch', `/${id}${path}`, { ...body, version: 1 }, 403, key);
    }
    for (const key of ['riley', 'gm', 'admin'] as Key[]) await send('post', '/report', { ...form(), stoppedAt: 'Lincoln, NE' }, 403, key);
    expect((await db.query(`SELECT count(*)::int AS events FROM load_recovery_events`))[0].events).toBe(events);
  });

  it('gives a recovery manager Load recovery only, with two-step verification required, and the others the item under Recovery', async () => {
    const me = async (key: Key) => (await agents[key].get('/api/auth/me').set(headers).expect(200)).body;
    const riley = await me('riley');
    expect(riley.navigation.map((item: Row) => item.key)).toEqual(['loadrecovery', 'security']); expect(riley.landingPage).toBe('/load-recovery');
    const sections: [Key, string | null | undefined][] = [['riley', null], ['lead', null], ['gm', 'Recovery'], ['admin', 'Recovery'], ['manager', 'Recovery'], ['safety', 'Recovery'], ['emergency', undefined], ['it', undefined], ['viewer', undefined], ['claims', undefined]];
    for (const [key, section] of sections) expect((await me(key)).navigation.filter((item: Row) => item.key === 'loadrecovery').map((item: Row) => item.section)).toEqual(section === undefined ? [] : [section]);
    await db.query(`DELETE FROM staff_mfa WHERE "userId" = $1`, [users.riley.id]);
    const again = request.agent(app.getHttpServer());
    expect((await again.post('/api/auth/login').set(headers).send({ email: users.riley.email, password }).expect(200)).body.mfa).toBe('enrol');
    await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.riley.id);
  });

  it('gives an account the role from Staff accounts', async () => {
    const made = await agents.admin.post('/api/users').set(headers).send({ firstName: 'Noa', lastName: 'Example', email: 'lr.noa@example.test', role: Role.RECOVERY_MANAGER }).expect(201);
    expect((await db.query(`SELECT role FROM users WHERE email = 'lr.noa@example.test'`))[0].role).toBe(Role.RECOVERY_MANAGER); expect(made.body.role ?? made.body.user?.role).toBe(Role.RECOVERY_MANAGER);
    // An account that is there already can be moved to it as well.
    const [{ id }] = await db.query(`UPDATE users SET role = 'IT_SPECIALIST' WHERE email = 'lr.noa@example.test' RETURNING id`).then((answer: [{ id: string }[], number]) => answer[0]);
    await agents.admin.patch(`/api/users/${id}`).set(headers).send({ firstName: 'Noa', lastName: 'Example', email: 'lr.noa@example.test', role: Role.RECOVERY_MANAGER, status: UserStatus.ACTIVE }).expect(200);
    expect((await db.query(`SELECT role FROM users WHERE id = $1`, [id]))[0].role).toBe(Role.RECOVERY_MANAGER);
    await db.query(`DELETE FROM users WHERE email = 'lr.noa@example.test'`);
  });

  it('changes the details, names the changed fields in the history without their values, and leaves the places alone', async () => {
    const { id } = await start();
    await send('patch', `/${id}`, { ...form(), stoppedAt: 'Omaha, NE', version: 1 }, 400);
    expect((await send('patch', `/${id}`, { ...form(), version: 1 }, 200)).body.version).toBe(1);
    await send('patch', `/${id}`, { ...form({ driverName: 'Sam Rivers', phone: '', problem: 'DRIVER', problemReason: 'HEALTH', mcId: lakeside, dispatcherId: null }), version: 1 }, 200);
    const page = await get(`/${id}`);
    expect(page.recovery).toMatchObject({ driverName: 'Sam Rivers', phone: null, problem: 'DRIVER', problemReason: 'HEALTH', mc: 'Lakeside Carriers', dispatcher: null, stoppedAt: 'Lincoln, NE', truckNumber: '112', version: 2 });
    expect([...page.events[0].metadata.fields].sort()).toEqual(['dispatcherId', 'driverName', 'mcId', 'phone', 'problem', 'problemReason']);
    expect(JSON.stringify(page.events)).not.toContain('Rivers');
    // Another problem has no reason, and only an accident has a claim number.
    await send('patch', `/${id}`, { ...form({ problem: 'ACCIDENT', problemReason: 'HEALTH', claimNumber: 'c-0013' }), version: 2 }, 200);
    expect((await get(`/${id}`)).recovery).toMatchObject({ problem: 'ACCIDENT', problemReason: null, claimNumber: 'C-0013' });
    await send('patch', `/${id}`, { ...form({ claimNumber: 'C-0013' }), version: 3 }, 200);
    expect((await get(`/${id}`)).recovery).toMatchObject({ problem: 'TRUCK', claimNumber: null });
  });

  it('answers 409 when it changed meanwhile, and changes nothing', async () => {
    const { id } = await start();
    await send('patch', `/${id}`, { ...form({ broker: 'Harbor Brokerage' }), version: 1 }, 200);
    for (const [method, path, body] of [['patch', '', form({ broker: 'Pinewood Logistics' })], ['post', '/manager', {}], ['post', '/not-needed', { reason: 'Fixed' }], ['post', '/start', {}]] as ['post' | 'patch', string, Row][]) {
      const answer = await expectStaleVersion(() => agents.gm[method](`/api/load-recoveries/${id}${path}`).set(headers).send({ ...body, version: 1 }), () => get(`/${id}`));
      expect((answer as unknown as { body: Row }).body.message).toBe('This changed since you opened it. Reload the page and try again.');
    }
    // Two people at once: one is saved, the other told.
    const both = await Promise.all([agents.riley, agents.gm].map((agent, i) => agent.patch(`/api/load-recoveries/${id}`).set(headers).send({ ...form({ broker: `Broker ${i} Example` }), version: 2 })));
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]);
  });

  it('starts a report, and lets anyone who can act become its recovery manager', async () => {
    const { id } = await reported();
    await send('post', `/${id}/manager`, { version: 1 }, 409);
    await send('post', `/${id}/start`, { version: 1 }, 200);
    await send('post', `/${id}/start`, { version: 2 }, 409);
    await send('post', `/${id}/manager`, { version: 2 }, 409);
    await send('post', `/${id}/manager`, { version: 2 }, 200, 'gm');
    const page = await get(`/${id}`);
    expect(page.recovery).toMatchObject({ status: 'FINDING', manager: 'Gale Marsh', version: 3 }); expect(page.mine).toBe(false);
    expect(page.events.map((event: Row) => [event.kind, event.by])).toEqual([['MANAGER_CHANGED', 'Gale Marsh'], ['STARTED', 'Riley Stone'], ['STARTED_DIRECT', 'Riley Stone']]);
  });

  it('marks one as not needed for good, with why, and frees its driver', async () => {
    const { id } = await reported();
    await send('post', `/${id}/not-needed`, { version: 1, reason: ' ' }, 400);
    expect((await get('')).items).toHaveLength(1);
    await send('post', `/${id}/not-needed`, { version: 1, reason: 'Air line fixed' }, 200);
    expect((await get(`/${id}`)).events[0]).toMatchObject({ kind: 'NOT_NEEDED', body: 'Air line fixed', by: 'Riley Stone' });
    expect((await send('post', '/check', { driverName: 'Sam Rivera' }, 200)).body.busy).toEqual([]);
    for (const [method, path, body] of [['patch', '', form()], ['post', '/not-needed', { reason: 'Again' }], ['post', '/start', {}], ['post', '/manager', {}]] as ['post' | 'patch', string, Row][]) await refused(id, method, path, { ...body, version: 2 }, 'gm');
    await send('post', `/${id}/notes`, { note: 'Kai is driving again' }, 200);
  });

  it.each(['RECOVERY', 'CARRIER'])('can’t mark one as not needed once a %s had the load, or after Finding a driver', async kind => {
    const { id } = await start();
    await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name) VALUES ($1, $2, 'Jo Kim')`, [id, kind]);
    await refused(id, 'post', '/not-needed', { version: 1, reason: 'Fixed' });
    await db.query(`DELETE FROM load_recovery_drivers WHERE kind = $1`, [kind]);
    for (const status of ['ON_THE_WAY', 'AMOUNTS', 'FINISHED']) { await db.query(`UPDATE load_recoveries SET status = $2 WHERE id = $1`, [id, status]); await refused(id, 'post', '/not-needed', { version: 1, reason: 'Fixed' }); }
    // Finished keeps its details; a note and its recovery manager can still change.
    await refused(id, 'patch', '', { ...form({ broker: 'Harbor Brokerage' }), version: 1 });
    await send('post', `/${id}/manager`, { version: 1 }, 200, 'gm');
  });

  it('writes notes without moving the version, and clears a note or a reason for good', async () => {
    const { id } = await start();
    await send('post', `/${id}/notes`, { note: 'Fictional medical words', shared: true }, 200);
    await send('post', `/${id}/notes`, { note: 'Receiver opens at 6 AM.' }, 200);
    expect(await version(id)).toBe(1);
    const [later, earlier] = (await get(`/${id}`)).events;
    expect([later.shared, earlier.shared]).toEqual([false, true]);
    await send('post', `/${id}/notes/clear`, { eventId: earlier.id, reason: '' }, 400);
    await send('post', `/${id}/notes/clear`, { eventId: earlier.id, reason: 'Medical details' }, 200, 'gm');
    await send('post', `/${id}/notes/clear`, { eventId: earlier.id, reason: 'Again' }, 409);
    expect((await get(`/${id}`)).events[1]).toMatchObject({ kind: 'NOTE', body: null, by: 'Riley Stone', clearedBy: 'Gale Marsh', clearReason: 'Medical details' });
    // The Note under What happened, and why it wasn't needed.
    await send('post', `/${id}/notes/clear`, { reason: 'Wrong load' }, 200);
    await send('post', `/${id}/notes/clear`, { reason: 'Again' }, 409);
    await send('post', `/${id}/not-needed`, { version: 2, reason: 'Fictional reason words' }, 200);
    const page = await get(`/${id}`); expect(page.recovery.note).toBeNull();
    await send('post', `/${id}/notes/clear`, { eventId: page.events[0].id, reason: 'Names someone' }, 200);
    expect(JSON.stringify(await db.query(`SELECT * FROM load_recovery_events`))).not.toMatch(/medical words|reason words/);
    // Not another recovery's note, nor an event with nothing typed.
    const other = await start(); await send('post', `/${other.id}/notes/clear`, { eventId: later.id, reason: 'Wrong' }, 404);
    await send('post', `/${other.id}/notes/clear`, { eventId: (await get(`/${other.id}`)).events[0].id, reason: 'Wrong' }, 404);
  });

  it('warns about the same load and MC, and about a driver, phone or truck still busy, and never refuses', async () => {
    const first = await start();
    const check = async (body: Row) => (await send('post', '/check', body, 200)).body as { reported: Row[]; busy: Row[] };
    expect((await check({ loadNumber: ' 448812 ', mcId: northwind })).reported).toEqual([first]);
    expect((await check({ loadNumber: '448812', mcId: lakeside })).reported).toEqual([]);
    expect((await check({ loadNumber: '448812' })).reported).toEqual([]);
    expect((await check({ driverName: 'sam  RIVERA' })).busy).toEqual([expect.objectContaining({ ...first, name: 'Sam Rivera', sameName: true, maybeSame: false, samePhone: false, sameTruck: false })]);
    expect((await check({ phone: '+1 202 555 0119' })).busy).toEqual([expect.objectContaining({ samePhone: true, sameName: false })]);
    expect((await check({ truckNumber: '#112' })).busy).toEqual([expect.objectContaining({ sameTruck: true })]);
    // Half-typed values match nothing.
    expect(await check({ driverName: 'Sam Riv', phone: '555', truckNumber: '11' })).toEqual({ reported: [], busy: [] });
    // One word is a guess, whichever of the two is short; the phone or the truck makes it sure.
    for (const driverName of ['sam', 'Rivera']) expect((await check({ driverName })).busy).toEqual([expect.objectContaining({ ...first, name: 'Sam Rivera', sameName: true, maybeSame: true })]);
    expect((await check({ driverName: 'Sam', truckNumber: '112' })).busy).toEqual([expect.objectContaining({ maybeSame: false, sameTruck: true })]);
    expect((await check({ driverName: 'Sam', phone: '(202) 555-0119' })).busy).toEqual([expect.objectContaining({ maybeSame: false, samePhone: true })]);
    for (const driverName of ['Sa', 'Sam Stone', 'Samuel']) expect((await check({ driverName })).busy).toEqual([]);
    const ali = await start({ driverName: 'Ali', truckNumber: '900', phone: null, loadNumber: '9001' });
    for (const driverName of ['ALI', 'Ali Example']) expect((await check({ driverName })).busy).toEqual([expect.objectContaining({ ...ali, name: 'Ali', maybeSame: true })]);
    await send('post', `/${ali.id}/not-needed`, { version: 1, reason: 'Only for the names' }, 200);
    // Two started at once both say so on their pages, and neither names itself.
    const second = await start(), page = await get(`/${second.id}`);
    expect(page.warnings).toMatchObject({ reported: [first], busy: [{ id: first.id }] });
    expect((await get(`/${first.id}`)).warnings).toMatchObject({ reported: [second], busy: [{ id: second.id }] });
    await send('post', `/${second.id}/not-needed`, { version: 1, reason: 'The same load' }, 200);
    expect((await get(`/${first.id}`)).warnings).toEqual({ reported: [], busy: [] });
    expect((await get(`/${second.id}`)).warnings).toEqual({ reported: [], busy: [] });
  });

  it('lists open ones in the order they need someone, and searches and counts together', async () => {
    const made: Record<string, string> = {};
    for (const [name, status, due] of [['Amounts', 'AMOUNTS', null], ['Later', 'ON_THE_WAY', '2026-12-30T08:00'], ['NoDue', 'FINDING', null], ['Sooner', 'FINDING', '2026-12-28T21:00'], ['New', 'NEW', null], ['Done', 'FINISHED', null], ['Unneeded', 'NOT_NEEDED', null]] as [string, string, string | null][]) {
      made[name] = (await start({ driverName: `${name} Example`, loadNumber: `L-${name}`, deliveryDue: due })).id;
      await db.query(`UPDATE load_recoveries SET status = $2 WHERE id = $1`, [made[name], status]);
    }
    const names = async (query: string) => (await get(query)).items.map((row: { driverName: string }) => row.driverName.split(' ')[0]);
    expect(await names('')).toEqual(['New', 'Sooner', 'Later', 'NoDue', 'Amounts']);
    expect(await names('?status=ALL')).toEqual(['Unneeded', 'Done', 'New', 'Sooner', 'NoDue', 'Later', 'Amounts']);
    expect((await get('')).counts).toEqual({ OPEN: 5, FINISHED: 1, NOT_NEEDED: 1, ALL: 7 });
    expect(await names('?search=l-sooner')).toEqual(['Sooner']);
    expect((await get('?search=l-sooner')).counts).toEqual({ OPEN: 1, FINISHED: 0, NOT_NEEDED: 0, ALL: 1 });
    expect(await names('?status=ALL&search=done%20ex')).toEqual(['Done']);
    expect(await names('?search=%25')).toEqual([]);
    const sooner = await get(`/${made.Sooner}`); await send('patch', `/${made.Sooner}`, { ...form({ driverName: 'Sooner Example', loadNumber: 'L-Sooner', broker: 'Pinewood Logistics', truckNumber: 'ZX-77' }), version: 1 }, 200);
    for (const search of [sooner.recovery.numberLabel, 'pinewood', 'zx-77']) expect(await names(`?search=${search}`)).toEqual(['Sooner']);
    await db.query(`INSERT INTO load_recoveries (status, problem, "stoppedAt", "mcId") SELECT 'FINISHED', 'TRUCK', 'Lincoln, NE', $1 FROM generate_series(1, 30)`, [northwind]);
    const page = await get('?status=FINISHED&page=2');
    expect(page).toMatchObject({ total: 31, page: 2, pageCount: 2, pageSize: 25 }); expect(page.items).toHaveLength(6);
    expect((await get('?status=FINISHED&page=99')).page).toBe(2);
  });

  it('empties the dispatcher when Keeping records deletes them, and gives typed drivers’ names to the masking list', async () => {
    const { id } = await start({ driverName: 'nurbek Ashyrkulov.' });
    // Any typed driver but a carrier; a period or small letters hide nothing from the list.
    for (const [kind, name] of [['ASKED', 'Azamat St.Toktobek'], ['ASKED', 'temirlan'], ['RECOVERY', 'бакыт сыдыков'], ['CARRIER', 'Granite Haulworks'], ['ASKED', 'Unknown'], ['ASKED', 'new driver'], ['ASKED', 'Kanat Driver']]) await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, outcome) VALUES ($1, $2::text, $3, CASE WHEN $2::text <> 'ASKED' THEN 'DID_NOT_GO' END)`, [id, kind, name]);
    const { people } = await knownNames(db);
    expect(people).toEqual(expect.arrayContaining(['Nurbek', 'Ashyrkulov', 'Azamat', 'Toktobek', 'Temirlan', 'Бакыт', 'Сыдыков']));
    expect(people).not.toEqual(expect.arrayContaining(['Haulworks'])); expect(people).not.toEqual(expect.arrayContaining(['Granite']));
    // A filler is no name: hiding "driver" would hide it in every question.
    expect(people).toContain('Kanat'); for (const word of ['Unknown', 'New', 'Driver']) expect(people).not.toContain(word);
    expect(KNOWN_REFERENCES.has('load_recoveries.dispatcherId')).toBe(true);
    await db.transaction(em => deleteMember(em, dispatcher));
    expect((await get(`/${id}`)).recovery).toMatchObject({ dispatcherId: null, dispatcher: null, dispatcherRemoved: true, version: 2 });
    // Another change keeps "A former dispatcher"; a new dispatcher ends it.
    const typed = { driverName: 'Nurbek Ashyrkulov', dispatcherId: null };
    await send('patch', `/${id}`, { ...form({ ...typed, broker: 'Harbor Brokerage' }), version: 2 }, 200);
    expect((await get(`/${id}`)).recovery.dispatcherRemoved).toBe(true);
    const [next] = await db.query(`INSERT INTO dispatch_members ("firstName", "lastName", "joinedAt") VALUES ('Noa', 'Example', now()) RETURNING id`);
    await send('patch', `/${id}`, { ...form({ ...typed, dispatcherId: next.id }), version: 3 }, 200);
    expect((await get(`/${id}`)).recovery).toMatchObject({ dispatcherRemoved: false, dispatcher: 'Noa Example' });
  });

  it('saves the price, the miles and the three places, and says what to offer', async () => {
    const { id } = await start({ price: '4,870.00', wholeMiles: '1137' });
    expect(await get(`/${id}`)).toMatchObject({ recovery: { priceCents: 487000, wholeMiles: 1137, milesDriven: null }, offer: null, can: { notNeeded: true } });
    await send('patch', `/${id}/price-miles`, { ...trip({ price: '4870', wholeMiles: '1137', milesDriven: '412', stoppedAt: 'omaha, ne', origin: '' }), version: 1 }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { stoppedAt: 'Omaha, NE', origin: null, deliversTo: 'Chicago, IL', milesDriven: 412, version: 2 }, offer: { milesLeft: 725, payCents: 310532, perMileCents: 428 } });
    expect(page.events[0]).toMatchObject({ kind: 'PRICE_MILES_CHANGED', body: null }); expect([...page.events[0].metadata.fields].sort()).toEqual(['milesDriven', 'origin', 'stoppedAt']);
    // The same again changes nothing; emptied, there is nothing to offer.
    expect((await send('patch', `/${id}/price-miles`, { ...trip({ price: '4870', wholeMiles: '1137', milesDriven: '412', stoppedAt: 'Omaha, NE', origin: null }), version: 2 }, 200)).body.version).toBe(2);
    await send('patch', `/${id}/price-miles`, { ...trip({ price: '' }), version: 2 }, 200); expect((await get(`/${id}`)).offer).toBeNull();
    for (const [over, words] of [[{ milesDriven: '1000' }, 'fewer than the whole trip'], [{ stoppedAt: '' }, 'Type a city and state'], [{ stoppedAt: 'Truck stop, I-80 exit 401' }, 'Type a city and state'], [{ price: '$1,000,000.01' }, 'up to $1,000,000'], [{ milesDriven: '-1' }, 'whole miles']] as [Row, string][])
      expect(JSON.stringify((await send('patch', `/${id}/price-miles`, { ...trip(over), version: 3 }, 400)).body.message)).toContain(words);
  });

  it('works out what a dialog shows while it is typed, and saves nothing', async () => {
    const { id } = await start(), work = async (body: Row) => (await send('post', `/${id}/calculate`, body, 200)).body;
    expect(await work({ pay: '3000' })).toEqual({ split: null, milesLeft: null, offer: null, extraCents: null, emptyCents: null, partCents: null, keepsCents: null, driverCents: null });
    expect(await work({ price: '5000', wholeMiles: '1000', milesDriven: '500', pay: '2200' })).toMatchObject({ offer: { milesLeft: 500, payCents: 250000 }, extraCents: -30000 });
    await send('patch', `/${id}/price-miles`, { ...trip(), version: 1 }, 200);
    expect(await work({ pay: '3000', emptyMiles: '80', emptyRate: '5', miles: '200' })).toEqual({ split: null, milesLeft: 500, offer: { milesLeft: 500, payCents: 250000, perMileCents: 500 }, extraCents: 50000, emptyCents: 40000, partCents: 120000, keepsCents: null, driverCents: null });
    expect((await work({ pay: '3000', miles: '501' })).partCents).toBeNull(); expect((await work({ price: null })).offer).toBeNull();
    expect(await version(id)).toBe(2);
  });

  it('keeps the drivers asked, closest first, with their answers, and hides a removed one', async () => {
    const { id, driver } = await asked();
    await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Drew Patel', truckNumber: '233', mcId: northwind, phone: '(202) 555-0133', place: '', emptyMiles: '', answer: 'WAITING', pay: '' }), version: 3 }, 200);
    await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Robin Cole', emptyMiles: '0', answer: 'NO', pay: null }), version: 4 }, 200);
    const page = await get(`/${id}`);
    expect(page.asked.map((row: Row) => [row.name, row.emptyMiles, row.answer, row.wantsCents, row.place, row.mc])).toEqual([['Robin Cole', 0, 'NO', null, 'Omaha, NE', 'Lakeside Carriers'], ['Jo Kim', 80, 'YES', 300000, 'Omaha, NE', 'Lakeside Carriers'], ['Drew Patel', null, 'WAITING', null, null, 'Northwind Freight']]);
    // The history names the driver by their row, so it isn't in what it keeps; a driver asked isn't busy.
    expect(page.events[2]).toMatchObject({ kind: 'DRIVER_ASKED', driver: 'Jo Kim', metadata: { driverId: driver, answer: 'YES', wantsCents: 300000, emptyMiles: 80 } });
    expect(JSON.stringify(await db.query('SELECT metadata, body FROM load_recovery_events'))).not.toMatch(/Kim|Omaha/);
    expect((await send('post', '/check', { driverName: 'Jo Kim' }, 200)).body.busy).toEqual([]);
    expect((await get('?search=jo%20kim')).items).toEqual([expect.objectContaining({ id, asked: 3 })]);
    await send('patch', `/${id}/drivers/${driver}`, { ...jo({ answer: 'NO', pay: '' }), version: 5 }, 200);
    // The same again changes nothing and says nothing; a typing mistake is said as what it was, never as a new answer.
    expect((await send('patch', `/${id}/drivers/${driver}`, { ...jo({ answer: 'NO', pay: '' }), version: 6 }, 200)).body.version).toBe(6); expect((await get(`/${id}`)).events.filter((event: Row) => event.kind === 'ANSWER_CHANGED')).toHaveLength(1);
    await send('patch', `/${id}/drivers/${driver}`, { ...jo({ answer: 'NO', pay: '', phone: '(202) 555-0128' }), version: 6 }, 200);
    expect((await get(`/${id}`)).events[0]).toMatchObject({ kind: 'ANSWER_CHANGED', metadata: { fields: ['phone'] } }); await db.query(`DELETE FROM load_recovery_events WHERE metadata->'fields' = '["phone"]'`);
    await send('post', `/${id}/drivers/${driver}/remove`, { version: 7 }, 200);
    const after = await get(`/${id}`);
    expect(after.asked.map((row: Row) => row.name)).toEqual(['Robin Cole', 'Drew Patel']); expect(after.events.slice(0, 2).map((event: Row) => [event.kind, event.driver])).toEqual([['ASKED_REMOVED', 'Jo Kim'], ['ANSWER_CHANGED', 'Jo Kim']]);
    expect(await db.query(`SELECT name, "wantsCents", "removedBy" FROM load_recovery_drivers WHERE id = $1 AND "removedAt" IS NOT NULL`, [driver])).toEqual([{ name: 'Jo Kim', wantsCents: null, removedBy: users.riley.id }]);
    expect((await get('?search=jo%20kim')).total).toBe(0);
    // A removed driver, another recovery's, or the first driver can't be changed, removed or given the load.
    const other = await start(), [sam] = await db.query(`SELECT id FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id]);
    for (const [recovery, row] of [[id, driver], [other.id, page.asked[0].id], [id, sam.id]] as [string, string][]) {
      const now = await version(recovery);
      await send('patch', `/${recovery}/drivers/${row}`, { ...jo(), version: now }, 404); await send('post', `/${recovery}/drivers/${row}/remove`, { version: now }, 404); await send('post', `/${recovery}/drivers/${row}/give`, { ...giving(), version: now }, 404);
    }
  });

  it.each([['a phone of 3 digits', { phone: '555' }, '7 to 15 digits'], ['a street', { place: '12 Main St, Omaha, NE' }, 'Type a city and state'], ['no answer', { answer: '' }, 'Choose their answer'], ['a pay with words', { pay: '3000 cash' }, 'Type the pay in dollars'],
    ['an unknown MC', { mcId: randomUUID() }, 'Choose an MC']] as [string, Row, string][])('refuses a driver asked with %s', async (_what, over, words) => {
    const { id } = await start();
    expect(JSON.stringify((await send('post', `/${id}/drivers`, { ...jo(over), version: 1 }, 400)).body.message)).toContain(words); expect(await version(id)).toBe(1);
  });

  it('gives the load to a driver who wants to go: on the way, the driver busy, and the ticks kept, without asking Safety', async () => {
    const { id, driver } = await given(), page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'ON_THE_WAY', version: 4, givenTo: 'Jo Kim', givenTruck: '207' }, asked: [], can: { notNeeded: false },
      given: { id: driver, kind: 'RECOVERY', name: 'Jo Kim', mc: 'Lakeside Carriers', truckNumber: '207', agreedCents: 300000, emptyMiles: 80, emptyRateCents: 500, expectedAt: '2026-12-29T07:00', payCents: null } });
    expect(page.events[0]).toMatchObject({ kind: 'LOAD_GIVEN', by: 'Riley Stone', driver: 'Jo Kim', metadata: { agreedCents: 300000, truckNumber: '207', hoursOk: true, brokerOk: true } });
    expect((await send('post', '/check', { driverName: 'Jo Kim' }, 200)).body.busy).toEqual([expect.objectContaining({ id, sameName: true })]);
    // Another load with the same driver: a warning on both pages, never a refusal.
    const other = await start({ driverName: 'Jo Kim', truckNumber: '9', phone: '', loadNumber: 'X-1' });
    expect((await get(`/${id}`)).warnings.busy).toEqual([expect.objectContaining({ id: other.id, sameName: true })]);
    // Its first driver is a guess by one word there, and its recovery driver's truck a sure match: only the sure one is said.
    await send('post', `/${other.id}/not-needed`, { version: 1, reason: 'Only for the names' }, 200); const sam = await start({ driverName: 'Sam', truckNumber: '207', phone: '', loadNumber: 'X-2' });
    expect((await get(`/${id}`)).warnings.busy).toEqual([expect.objectContaining({ id: sam.id, name: 'Sam', maybeSame: false, sameTruck: true })]);
    for (const [path, body] of [['/drivers', jo()], [`/drivers/${driver}/give`, giving()], ['/not-needed', { reason: 'Fixed' }]] as [string, Row][]) await refused(id, 'post', path, { ...body, version: 4 });
  });

  it('needs no phone for a driver asked, nor once they have the load, and keeps one that is typed', async () => {
    const { id } = await start(), phone = async () => { const page = await get(`/${id}`); return (page.given ?? page.asked[0]).phone; };
    const driver = (await send('post', `/${id}/drivers`, { ...jo({ phone: '' }), version: 1 }, 200)).body.driverId; expect(await phone()).toBeNull();
    await send('patch', `/${id}/drivers/${driver}`, { ...jo({ phone: '(202) 555-0127' }), version: 2 }, 200); expect(await phone()).toBe('(202) 555-0127');
    await send('patch', `/${id}/drivers/${driver}`, { ...jo({ phone: null }), version: 3 }, 200); expect(await phone()).toBeNull();
    await send('patch', `/${id}/price-miles`, { ...trip(), version: 4 }, 200); await send('post', `/${id}/drivers/${driver}/give`, { ...giving(), version: 5 }, 200); expect(await phone()).toBeNull();
    const change = (over: Row) => ({ ...giving(), take: undefined, truckNumber: '207', truckType: 'SEMI', ...over });
    await send('patch', `/${id}/drivers/${driver}/given`, { ...change({ phone: '', pay: '3100' }), version: 6 }, 200); expect(await phone()).toBeNull();
    await send('patch', `/${id}/drivers/${driver}/given`, { ...change({ phone: '555' }), version: 7 }, 400);
    await send('patch', `/${id}/drivers/${driver}/given`, { ...change({ phone: '(202) 555-0128', pay: '3100' }), version: 7 }, 200); expect(await phone()).toBe('(202) 555-0128');
  });

  it('gives nobody the load without the price and miles, a yes and every tick that applies', async () => {
    const { id } = await start(), driver = (await send('post', `/${id}/drivers`, { ...jo({ answer: 'WAITING' }), version: 1 }, 200)).body.driverId, path = `/drivers/${driver}/give`;
    expect(((await refused(id, 'post', path, { ...giving(), version: 2 })) as unknown as { body: Row }).body.message).toBe('Record that Jo wants to go first.');
    await send('patch', `/${id}/drivers/${driver}`, { ...jo(), version: 2 }, 200);
    expect(((await refused(id, 'post', path, { ...giving(), version: 3 })) as unknown as { body: Row }).body.message).toBe('Add the price and miles first.');
    await send('patch', `/${id}/price-miles`, { ...trip(), version: 3 }, 200);
    const before = await get(`/${id}`);
    for (const [over, words] of [[{ hoursOk: undefined }, 'Ask Jo about driving hours, then tick this.'], [{ brokerOk: false }, 'Ask the broker, then tick this.'], [{ ownersTruck: true }, 'Ask the owner, then tick this.'],
      [{ pay: '' }, 'Type the pay in dollars'], [{ expectedAt: '' }, 'Type the day and time'], [{ emptyRate: '' }, 'an empty mile pays'], [{ take: 'PLANE' }, 'Choose how']] as [Row, string][])
      expect(JSON.stringify((await send('post', `/${id}${path}`, { ...giving(over), version: 4 }, 400)).body.message)).toContain(words);
    expect(await get(`/${id}`)).toEqual(before);
    // By driving the stopped truck: that truck's number, and the broker is asked only because the MC is another one.
    await send('post', `/${id}${path}`, { ...giving({ take: 'STOPPED', brokerOk: false }), version: 4 }, 400);
    await send('patch', `/${id}`, { ...form({ mcId: lakeside }), version: 4 }, 200);
    // Another truck alone, with the same MC, asks the broker too.
    await refused400(id, 'post', path, { ...giving({ brokerOk: false }), version: 5 }, 'Ask the broker, then tick this.');
    await send('post', `/${id}${path}`, { ...giving({ take: 'STOPPED', brokerOk: false, ownersTruck: true, ownerOk: true, emptyMiles: '', emptyRate: '' }), version: 5 }, 200);
    const page = await get(`/${id}`);
    expect(page.given).toMatchObject({ truckNumber: '112', truckType: 'SEMI', emptyMiles: null, emptyRateCents: null }); expect(page.events[0].metadata).toMatchObject({ ownerOk: true }); expect(page.events[0].metadata.brokerOk).toBeUndefined();
  });

  it('reads one truck the same however its number is written, so nobody is asked about it again', async () => {
    const { id } = await start({ mcId: lakeside, truckNumber: 'A7' }); await send('patch', `/${id}/price-miles`, { ...trip(), version: 1 }, 200);
    const driver = (await send('post', `/${id}/drivers`, { ...jo({ truckNumber: 'a7' }), version: 2 }, 200)).body.driverId;
    await send('post', `/${id}/drivers/${driver}/give`, { ...giving({ brokerOk: false }), version: 3 }, 200);
    await send('patch', `/${id}/drivers/${driver}/given`, { pay: '3000', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', phone: '(202) 555-0127', truckNumber: 'A7', truckType: 'SEMI', version: 4 }, 200);
    const page = await get(`/${id}`); expect(page.given.truckNumber).toBe('A7'); expect(page.events[0].metadata).toEqual({ driverId: driver, fields: ['truckNumber'] });
    // Its first driver and its recovery driver are both busy with it, and it is said once.
    expect((await send('post', '/check', { truckNumber: 'a7' }, 200)).body.busy).toEqual([expect.objectContaining({ id, sameTruck: true })]);
    expect((await send('post', '/check', { truckNumber: 'a7', driverName: 'Jo Kim' }, 200)).body.busy).toEqual([expect.objectContaining({ id, name: 'Jo Kim', sameName: true })]);
  });

  it('gives the load once when two people press it, and refuses an older version everywhere', async () => {
    const { id, driver } = await asked(), second = (await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Drew Patel' }), version: 3 }, 200)).body.driverId;
    // While each of these would be allowed, so only the version refuses it.
    for (const [method, path, body] of [['post', '/drivers', jo()], ['patch', `/drivers/${driver}`, jo({ answer: 'NO' })], ['post', `/drivers/${driver}/remove`, {}], ['post', `/drivers/${driver}/give`, giving()]] as ['post' | 'patch', string, Row][])
      expect((await expectStaleVersion(() => agents.gm[method](`/api/load-recoveries/${id}${path}`).set(headers).send({ ...body, version: 3 }), () => get(`/${id}`)) as unknown as { body: Row }).body.message).toBe('This changed since you opened it. Reload the page and try again.');
    const both = await Promise.all([[agents.riley, driver], [agents.gm, second]].map(([agent, row]) => (agent as Agent).post(`/api/load-recoveries/${id}/drivers/${row as string}/give`).set(headers).send({ ...giving(), version: 4 })));
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]);
    expect(await db.query(`SELECT count(*)::int AS n FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'RECOVERY'`, [id])).toEqual([{ n: 1 }]);
    const has = (await get(`/${id}`)).given.id, other = has === driver ? second : driver;
    // The one who was asked and didn't get it can't be changed or removed once the load is on the way.
    await refused(id, 'patch', `/drivers/${other}`, { ...jo(), version: 5 }); await refused(id, 'post', `/drivers/${other}/remove`, { version: 5 });
    for (const [method, path, body] of [['patch', '/price-miles', trip({ price: '6000' })], ['patch', `/drivers/${has}/given`, { ...giving({ pay: '3100' }), take: undefined, phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI' }],
      ['post', '/delivered', { deliveredAt: '2026-01-02T08:00' }], ['post', '/not-delivered', { reason: 'Lost', miles: '1', pay: '1' }]] as ['post' | 'patch', string, Row][])
      await expectStaleVersion(() => agents.gm[method](`/api/load-recoveries/${id}${path}`).set(headers).send({ ...body, version: 4 }), () => get(`/${id}`));
  });

  it('changes the recovery driver on the way, and asks for the ticks again only for another truck', async () => {
    const { id, driver } = await given(), path = `/${id}/drivers/${driver}/given`;
    const body = (over: Row = {}): Row => ({ phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI', pay: '3000', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', ...over });
    expect((await send('patch', path, { ...body(), version: 4 }, 200)).body.version).toBe(4);
    await send('patch', path, { ...body({ pay: '3200', expectedAt: '2026-12-29T09:30' }), version: 4 }, 200);
    let page = await get(`/${id}`);
    expect(page.given).toMatchObject({ agreedCents: 320000, expectedAt: '2026-12-29T09:30' }); expect(page.events[0]).toMatchObject({ kind: 'DRIVER_CHANGED', metadata: { fields: ['agreedCents', 'expectedAt'], agreedCents: 320000 } });
    const message = JSON.stringify((await send('patch', path, { ...body({ truckNumber: '300' }), version: 5 }, 400)).body.message);
    for (const words of ['driving hours', 'Ask the broker']) expect(message).toContain(words);
    await send('patch', path, { ...body({ pay: '3200', truckNumber: '300', hoursOk: true, brokerOk: true }), version: 5 }, 200, 'gm');
    page = await get(`/${id}`); expect(page.given).toMatchObject({ truckNumber: '300' }); expect(page.events[0].metadata).toMatchObject({ truckNumber: '300', hoursOk: true });
    // The price and miles can be corrected on the way, never emptied.
    await send('patch', `/${id}/price-miles`, { ...trip({ price: '' }), version: 6 }, 400); await send('patch', `/${id}/price-miles`, { ...trip({ milesDriven: '480' }), version: 6 }, 200);
    expect((await get(`/${id}`)).offer.milesLeft).toBe(520);
  });

  it('marks a load as delivered: the last miles are the driver’s, nobody is busy, and the group’s message is still true', async () => {
    const { id, driver } = await given(), soon = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 16);
    await send('post', `/${id}/delivered`, { version: 4, deliveredAt: soon }, 400); await send('post', `/${id}/delivered`, { version: 4, deliveredAt: '' }, 400);
    await db.query(`UPDATE load_recoveries SET "deliveryDue" = '2026-01-02 07:00' WHERE id = $1`, [id]);
    await send('post', `/${id}/delivered`, { version: 4, deliveredAt: '2026-01-02T08:00' }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'AMOUNTS', deliveredAt: '2026-01-02T08:00', late: true, version: 5 }, given: { id: driver, miles: 500, payCents: 300000 } });
    expect(page.events[0]).toMatchObject({ kind: 'DELIVERED', metadata: { from: 'ON_THE_WAY' } });
    expect(await Promise.all(['LR_NEW', 'LR_DELIVERED', 'LR_NOT_DELIVERED'].map(kind => itRequestOpen(db, kind, id)))).toEqual([false, true, false]);
    expect(await db.query(`SELECT count(*)::int AS n FROM load_recovery_drivers WHERE "recoveryId" = $1 AND "busyAt" IS NOT NULL AND "freeAt" IS NULL`, [id])).toEqual([{ n: 0 }]);
    for (const [method, path, body] of [['post', '/delivered', { deliveredAt: '2026-01-02T08:00' }], ['post', '/not-delivered', { reason: 'Lost' }], ['patch', '/price-miles', trip()], ['post', '/drivers', jo()], ['patch', `/drivers/${driver}/given`, { ...giving(), take: undefined, phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI' }], ['post', '/not-needed', { reason: 'Fixed' }]] as ['post' | 'patch', string, Row][])
      await refused(id, method, path, { ...body, version: 5 });
    // The same driver stops on another load later: nothing to check here, where nobody is busy any more. The same load is still said.
    const { id: later } = await start({ truckNumber: '9' });
    expect((await get(`/${id}`)).warnings).toEqual({ reported: [expect.objectContaining({ id: later })], busy: [] });
    // Nobody has a load that is still being found a driver, or that nobody started.
    await refused(later, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00', version: 1 }); const { id: fresh } = await reported({ loadNumber: 'X-4' }); await refused(fresh, 'post', '/delivered', { deliveredAt: '2026-01-02T08:00', version: 1 });
  });

  it('is on time when it is delivered at the very minute it is due', async () => {
    const { id } = await given(); await db.query(`UPDATE load_recoveries SET "deliveryDue" = '2026-01-02 08:00' WHERE id = $1`, [id]);
    await send('post', `/${id}/delivered`, { version: 4, deliveredAt: '2026-01-02T08:00' }, 200); expect((await get(`/${id}`)).recovery).toMatchObject({ deliveredAt: '2026-01-02T08:00', late: false });
  });

  it('marks a load as not delivered, with the driver’s miles and pay only while one has it, and its reason can be cleared', async () => {
    const { id } = await given(), end = (body: Row, status: number) => send('post', `/${id}/not-delivered`, { reason: 'The broker cancelled it', version: 4, ...body }, status);
    for (const [body, words] of [[{}, 'up to 500'], [{ miles: '501', pay: '1' }, 'up to 500'], [{ miles: '200' }, 'pay for those miles'], [{ miles: '200', pay: '1200', reason: ' ' }, 'Say what happened']] as [Row, string][]) expect(JSON.stringify((await end(body, 400)).body.message)).toContain(words);
    await end({ miles: '200', pay: '1200' }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'AMOUNTS', deliveredAt: null, late: false }, given: { miles: 200, payCents: 120000, agreedCents: 300000 } });
    expect(page.events[0]).toMatchObject({ kind: 'NOT_DELIVERED', body: 'The broker cancelled it' });
    expect(await Promise.all(['LR_DELIVERED', 'LR_NOT_DELIVERED'].map(kind => itRequestOpen(db, kind, id)))).toEqual([false, true]);
    await send('post', `/${id}/notes/clear`, { eventId: page.events[0].id, reason: 'Names someone' }, 200); expect((await get(`/${id}`)).events[0].body).toBeNull();
    // Nobody took it: no miles and no pay, and a price isn't needed.
    const { id: lost } = await start({ loadNumber: 'X-2' });
    await send('post', `/${lost}/not-delivered`, { reason: 'Lost', miles: '1', pay: '1', version: 1 }, 400);
    await send('post', `/${lost}/not-delivered`, { reason: 'Nobody can take it', version: 1 }, 200);
    expect((await get(`/${lost}`))).toMatchObject({ recovery: { status: 'AMOUNTS' }, given: null }); expect((await send('post', '/check', { truckNumber: '112' }, 200)).body.busy).toEqual([]);
    const { id: waiting } = await reported({ loadNumber: 'X-3' });
    for (const [method, path, body] of [['post', '/not-delivered', { reason: 'Lost' }], ['patch', '/price-miles', trip()], ['post', '/drivers', jo()]] as ['post' | 'patch', string, Row][]) await refused(waiting, method, path, { ...body, version: 1 });
  });


  it('keeps a second stop: the miles and pay of the driver who stopped, the place it is now, and what is left for the next one', async () => {
    const { id, driver } = await given(), at = `/drivers/${driver}/stopped`;
    // Someone else asked before: the load moves, so they are asked again.
    await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, answer, "wantsCents", "emptyMiles") VALUES ($1, 'ASKED', 'Lee Cole', 'YES', 260000, 90)`, [id]);
    for (const [over, words] of [[{ miles: '500' }, 'Jo drove with the load: fewer than 500'], [{ problem: 'DRIVER' }, 'can’t continue'], [{ stoppedAt: 'Des Moines' }, 'city and state'], [{ pay: '' }, 'pay']] as [Row, string][]) await refused400(id, 'post', at, { ...stop(over), version: 4 }, words);
    await expectStaleVersion(() => agents.gm.post(`/api/load-recoveries/${id}${at}`).set(headers).send({ ...stop(), version: 1 }), () => get(`/${id}`));
    await send('post', `/${id}${at}`, { ...stop({ problem: 'DRIVER', problemReason: 'HOURS' }), version: 4 }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'FINDING', version: 5, stoppedAt: 'Des Moines, IA', firstStoppedAt: 'Lincoln, NE', milesDriven: 500 }, given: null, driving: null, offer: { milesLeft: 300, payCents: 150000 }, firstPayCents: 250000,
      earlier: [{ id: driver, name: 'Jo Kim', stoppedAt: 'Des Moines, IA', stopProblem: 'DRIVER', stopReason: 'HOURS', miles: 200, payCents: 120000, agreedCents: 300000 }], stopped: { id: driver, truckNumber: '207', mcId: lakeside, mc: expect.any(String), carrier: false }, can: { notNeeded: false, putBack: null } });
    expect(page.asked).toMatchObject([{ name: 'Lee Cole', answer: 'WAITING', wantsCents: null, emptyMiles: null }]);
    expect(page.events[0]).toMatchObject({ kind: 'DRIVER_STOPPED', driver: 'Jo Kim', body: null, metadata: { driverId: driver, problem: 'DRIVER', miles: 200, payCents: 120000 } });
    // Why a driver couldn't go on is on their row, never in the history.
    expect(JSON.stringify(page.events)).not.toContain('HOURS');
    expect((await get('?search=207')).items).toMatchObject([{ id, givenTo: null, givenTruck: null }]); expect((await send('post', '/check', { truckNumber: '207' }, 200)).body.busy).toEqual([]);
    await refused(id, 'post', '/not-needed', { reason: 'Fixed', version: 5 }); await refused(id, 'post', at, { ...stop(), version: 5 });
    // Price and miles are still the first driver's own place and miles, and Jo's miles count.
    await refused400(id, 'patch', '/price-miles', { ...trip({ milesDriven: '800' }), version: 5 }, 'Count the 200 miles driven after Sam too.');
    await refused400(id, 'patch', '/price-miles', { ...trip({ price: '' }), version: 5 }, 'can’t be empty');
    await send('patch', `/${id}/price-miles`, { ...trip({ milesDriven: '400', stoppedAt: 'Omaha, NE' }), version: 5 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { stoppedAt: 'Des Moines, IA', firstStoppedAt: 'Omaha, NE' }, offer: { milesLeft: 400, payCents: 200000 } });
    expect((await send('post', `/${id}/calculate`, { milesDriven: '500' }, 200)).body.offer).toMatchObject({ milesLeft: 300 });
    // Where Jo stopped is corrected here too, on the load and on Jo's stop.
    await refused400(id, 'patch', '/price-miles', { ...trip({ milesDriven: '400', stoppedAt: 'Omaha, NE', lastStoppedAt: 'Ames' }), version: 6 }, 'city and state'); await send('patch', `/${id}/price-miles`, { ...trip({ milesDriven: '400', stoppedAt: 'Omaha, NE', lastStoppedAt: 'Ames, IA' }), version: 6 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { stoppedAt: 'Ames, IA', firstStoppedAt: 'Omaha, NE' }, earlier: [{ stoppedAt: 'Ames, IA' }] }); expect((await get(`/${id}`)).events[0].metadata).toEqual({ fields: ['lastStoppedAt'] });
    // A third driver takes over Jo's truck and drives the rest; the MC is Jo's, so the broker isn't asked, and it is Jo's truck they drive.
    const next = (await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Max Birch', truckNumber: '77', phone: '(202) 555-0140', pay: '1700' }), version: 7 }, 200)).body.driverId;
    await send('post', `/${id}/drivers/${next}/give`, { ...giving({ take: 'STOPPED', pay: '1700', brokerOk: undefined }), version: 8 }, 200);
    expect((await get(`/${id}`)).given).toMatchObject({ name: 'Max Birch', truckNumber: '207' });
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 9 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ given: { name: 'Max Birch', miles: 400, payCents: 170000 }, earlier: [{ name: 'Jo Kim', miles: 200, payCents: 120000 }] });
  });

  it('takes the load back from a driver who didn’t go: no miles, no pay, and it can still be not needed', async () => {
    const { id, driver } = await given(), at = `/${id}/drivers/${driver}/did-not-go`;
    await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name, answer, "wantsCents", "emptyMiles") VALUES ($1, 'ASKED', 'Lee Cole', 'YES', 260000, 90)`, [id]);
    await send('post', at, { reason: ' ', version: 4 }, 400); await send('post', at, { reason: 'Fictional 123-45-6789', version: 4 }, 400);
    await send('post', at, { reason: 'Changed their mind', version: 4 }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'FINDING', stoppedAt: 'Lincoln, NE', firstStoppedAt: null }, given: null, earlier: [], offer: { milesLeft: 500 }, asked: [{ name: 'Lee Cole', answer: 'YES', wantsCents: 260000, emptyMiles: 90 }], can: { notNeeded: true } });
    expect(page.events[0]).toMatchObject({ kind: 'DRIVER_DID_NOT_GO', body: 'Changed their mind', driver: 'Jo Kim', metadata: { driverId: driver } });
    expect((await send('post', '/check', { truckNumber: '207' }, 200)).body.busy).toEqual([]);
    await refused(id, 'patch', `/drivers/${driver}/given`, { phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI', pay: '3000', expectedAt: '2026-12-29T07:00', emptyMiles: '80', emptyRate: '5', version: 5 });
    await send('post', `/${id}/notes/clear`, { eventId: page.events[0].id, reason: 'Names someone' }, 200); expect((await get(`/${id}`)).events[0].body).toBeNull();
    await send('post', `/${id}/not-needed`, { reason: 'Truck repaired', version: 5 }, 200);
  });

  it('lets the first driver go on, stop again, and be paid by miles in all when it ends', async () => {
    const { id } = await asked(), at = `/${id}/first-continues`;
    for (const over of [{ hoursOk: false }, { truckNumber: '300' }, { expectedAt: '' }]) await send('post', at, { ...going(over), version: 3 }, 400);
    await send('post', at, { ...going(), version: 3 }, 200);
    let page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'ON_THE_WAY', givenTo: null }, given: null, driving: { expectedAt: '2026-12-29T07:00' }, can: { notNeeded: false } });
    expect(page.events[0]).toMatchObject({ kind: 'FIRST_CONTINUES', metadata: { truckNumber: '112', hoursOk: true } });
    await refused(id, 'post', '/first-continues', { ...going(), version: 4 }); await refused(id, 'post', '/carrier', { ...carrying(), version: 4 });
    // The time alone asks nobody; another truck asks the broker again, and Edit details can't slip one in.
    await send('patch', at, { expectedAt: '2026-12-29T08:00', truckNumber: '#112', truckType: 'SEMI', version: 4 }, 200);
    await refused400(id, 'patch', '/first-continues', { expectedAt: '2026-12-29T08:00', truckNumber: '300', truckType: 'SEMI', version: 5 }, 'Ask the broker');
    await refused400(id, 'patch', '', { ...form({ truckNumber: '300' }), version: 5 }, 'Sam is driving again');
    await send('patch', at, { ...going({ truckNumber: '300', brokerOk: true, expectedAt: '2026-12-29T08:00' }), version: 5 }, 200);
    expect((await get(`/${id}`)).recovery.truckNumber).toBe('300');
    const again = (miles: string) => ({ problem: 'ACCIDENT', stoppedAt: 'Des Moines, IA', miles, version: 6 });
    await refused400(id, 'post', '/first-stopped', again('499'), 'from 500 to 999'); await refused400(id, 'post', '/first-stopped', again('1000'), 'mark the load as delivered');
    await send('post', `/${id}/first-stopped`, again('700'), 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { status: 'FINDING', stoppedAt: 'Des Moines, IA', firstStoppedAt: null, firstStopProblem: 'ACCIDENT', firstStopReason: null, problem: 'TRUCK', exactPlace: 'Truck stop, I-80 exit 401', milesDriven: 700 }, driving: null, asked: [{ answer: 'WAITING' }], offer: { milesLeft: 300, payCents: 150000 } });
    // On again, and not delivered: the miles in all, and no pay is asked.
    await send('post', at, { ...going({ truckNumber: '300' }), version: 7 }, 200);
    for (const [body, words] of [[{ miles: '699' }, 'from 700 to 1,000'], [{ miles: '900', pay: '1' }, 'paid by miles']] as [Row, string][]) await refused400(id, 'post', '/not-delivered', { reason: 'Lost', ...body, version: 8 }, words);
    await send('post', `/${id}/not-delivered`, { reason: 'Lost', miles: '900', version: 8 }, 200); expect((await get(`/${id}`)).recovery.milesDriven).toBe(900);
    // By mistake: put back with the miles from before, then delivered, which is every mile there is.
    await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: 9 }, 200); page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'ON_THE_WAY', milesDriven: 700 }, driving: { expectedAt: '2026-12-29T07:00' } });
    expect(await itRequestOpen(db, 'LR_NOT_DELIVERED', id)).toBe(false);
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 10 }, 200); expect((await get(`/${id}`)).recovery).toMatchObject({ status: 'AMOUNTS', milesDriven: 1000 });
    // Put back would have Sam driving the truck, so another one is changed there; the rest can be corrected.
    await refused400(id, 'patch', '', { ...form({ truckNumber: '112' }), version: 11 }, 'put the load back to On the way'); await send('patch', `/${id}`, { ...form({ truckNumber: '300', broker: 'Corrected Brokerage' }), version: 11 }, 200);
  });

  it('gives the load to a carrier the broker found, but never to one of our MCs, and checks nothing else', async () => {
    const { id: bare } = await start(); await refused(bare, 'post', '/carrier', { ...carrying(), version: 1 });
    const { id } = await asked(), [{ name: ours }] = await db.query('SELECT name FROM mcs WHERE id = $1', [lakeside]);
    for (const name of [ours, `${ours}, LLC`, ours.toUpperCase().replace(' ', '-')]) await refused400(id, 'post', '/carrier', { ...carrying({ carrier: name }), version: 3 }, `${ours} is one of our MCs`);
    await refused400(id, 'post', '/carrier', { ...carrying({ notOurs: false }), version: 3 }, 'isn’t one of our drivers or MCs'); await refused400(id, 'post', '/carrier', { ...carrying({ carrier: 'Granite 123-45-6789' }), version: 3 }, 'Social Security');
    // An accounts-only MC has no drivers here, so its name is no reason to refuse.
    await db.query(`UPDATE mcs SET "accountsOnly" = true WHERE id = $1`, [lakeside]);
    await refused400(id, 'post', '/carrier', { ...carrying({ carrier: ours, notOurs: false }), version: 3 }, 'isn’t one of our drivers or MCs'); await db.query(`UPDATE mcs SET "accountsOnly" = false WHERE id = $1`, [lakeside]);
    const carrier = (await send('post', `/${id}/carrier`, { ...carrying(), version: 3 }, 200)).body && (await get(`/${id}`)).given.id as string;
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'ON_THE_WAY', givenTo: 'Granite Haul', givenKind: 'CARRIER' }, given: { kind: 'CARRIER', agreedCents: 160000, phone: '(202) 555-0166', truckNumber: null }, can: { notNeeded: false } });
    expect(page.events[0]).toMatchObject({ kind: 'CARRIER_GIVEN', metadata: { driverId: carrier, agreedCents: 160000, notOurs: true } });
    // A carrier is no driver: it is busy with nothing here.
    expect((await send('post', '/check', { driverName: 'Granite Haul', phone: '(202) 555-0166' }, 200)).body.busy).toEqual([]);
    const edit = (over: Row, at: number) => ({ ...carrying({ notOurs: undefined }), ...over, version: at });
    await refused400(id, 'patch', `/drivers/${carrier}/carrier`, edit({ carrier: 'Basalt Freight' }, 4), 'isn’t one of our drivers or MCs');
    await send('patch', `/${id}/drivers/${carrier}/carrier`, edit({ price: '1700' }, 4), 200);
    expect((await get(`/${id}`)).events[0]).toMatchObject({ kind: 'CARRIER_CHANGED', metadata: { fields: ['agreedCents'], agreedCents: 170000 } });
    // It stops too: there is no truck of ours to drive, and the broker is always asked about whoever is next.
    await send('post', `/${id}/drivers/${carrier}/stopped`, { ...stop({ pay: '680' }), version: 5 }, 200); expect((await kinds(id))[0]).toBe('DRIVER_STOPPED');
    const next = (await send('post', `/${id}/drivers`, { ...jo({ mcId: northwind, truckNumber: '112' }), version: 6 }, 200)).body.driverId, give = `/drivers/${next}/give`;
    await refused400(id, 'post', give, { ...giving({ take: 'STOPPED' }), version: 7 }, 'no truck of ours'); await refused400(id, 'post', give, { ...giving({ brokerOk: false }), version: 7 }, 'Ask the broker');
    await send('post', `/${id}${give}`, { ...giving(), version: 7 }, 200);
  });

  it('frees a carrier that didn’t go', async () => {
    const { id } = await asked(); await send('post', `/${id}/carrier`, { ...carrying(), version: 3 }, 200);
    await send('post', `/${id}/drivers/${(await get(`/${id}`)).given.id as string}/did-not-go`, { reason: 'Never came', version: 4 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { status: 'FINDING' }, given: null, earlier: [] }); expect((await kinds(id))[0]).toBe('DRIVER_DID_NOT_GO');
  });

  it('puts a load back where it was, with its driver busy again, unless that driver is on another load by now', async () => {
    const { id, driver } = await given(); await refused(id, 'post', '/put-back', { reason: 'Wrong', version: 4 });
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 4 }, 200);
    expect((await get(`/${id}`)).can.putBack).toEqual({ to: 'ON_THE_WAY', blockedBy: null }); await send('post', `/${id}/put-back`, { reason: '', version: 5 }, 400); await refused400(id, 'post', '/put-back', { reason: 'Fictional 123-45-6789', version: 5 }, 'Social Security');
    // The same name in the same truck is, even with no phone.
    const { id: twin } = await start({ driverName: 'Jo Kim', truckNumber: '207', phone: '', loadNumber: 'X-6' });
    expect((await get(`/${id}`)).can.putBack.blockedBy).toMatchObject({ id: twin }); await send('post', `/${twin}/not-needed`, { reason: 'Fixed', version: 1 }, 200);
    // Another Jo Kim with neither the phone nor the truck isn't the same person.
    const { id: namesake } = await start({ driverName: 'Jo Kim', truckNumber: '9', phone: '', loadNumber: 'X-7' });
    expect((await get(`/${id}`)).can.putBack.blockedBy).toBeNull(); await send('post', `/${namesake}/not-needed`, { reason: 'Fixed', version: 1 }, 200);
    const { id: other, numberLabel } = await start({ driverName: 'jo  kim', truckNumber: '9', phone: '202-555-0127', loadNumber: 'X-8' });
    expect((await get(`/${id}`)).can.putBack.blockedBy).toMatchObject({ id: other, numberLabel });
    await refused(id, 'post', '/put-back', { reason: 'Wrong load', version: 5 }); expect(JSON.stringify((await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: 5 }, 409)).body)).toContain(`is now on ${numberLabel}`);
    await send('post', `/${other}/not-needed`, { reason: 'Fixed', version: 1 }, 200);
    await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: 5 }, 200);
    const page = await get(`/${id}`);
    expect(page).toMatchObject({ recovery: { status: 'ON_THE_WAY', deliveredAt: null, milesDriven: 500 }, given: { id: driver, miles: null, payCents: null, agreedCents: 300000 }, can: { putBack: null } });
    expect(page.events[0]).toMatchObject({ kind: 'PUT_BACK', body: 'Wrong load', metadata: { to: 'ON_THE_WAY' } }); expect(await itRequestOpen(db, 'LR_DELIVERED', id)).toBe(false);
    await send('post', `/${id}/notes/clear`, { eventId: page.events[0].id, reason: 'Names someone' }, 200); expect((await get(`/${id}`)).events[0]).toMatchObject({ kind: 'PUT_BACK', body: null, clearable: false });
    expect(await db.query(`SELECT count(*)::int AS n FROM load_recovery_drivers WHERE "recoveryId" = $1 AND "busyAt" IS NOT NULL AND "freeAt" IS NULL`, [id])).toEqual([{ n: 2 }]);
    // Marked not delivered while nobody had it: back to Finding a driver.
    const { id: lost } = await start({ loadNumber: 'X-9', truckNumber: '10', driverName: 'Pat Lane', phone: '' }); await send('post', `/${lost}/not-delivered`, { reason: 'Lost', version: 1 }, 200);
    await send('post', `/${lost}/put-back`, { reason: 'Found one', version: 2 }, 200); expect((await get(`/${lost}`)).recovery.status).toBe('FINDING');
  });

  it('never changes a truck someone drives the load in from Edit details', async () => {
    const { id, driver } = await given({ take: 'STOPPED', brokerOk: true }), corrected = { ...form({ truckNumber: '121' }) };
    for (const over of [{ truckNumber: '121' }, { truckType: 'PICKUP' }]) await refused400(id, 'patch', '', { ...form(over), version: 4 }, 'Edit under Recovery driver first');
    await send('patch', `/${id}/drivers/${driver}/given`, { ...giving({ take: undefined, brokerOk: true }), phone: '(202) 555-0127', truckNumber: '121', truckType: 'SEMI', version: 4 }, 200);
    await send('patch', `/${id}`, { ...corrected, version: 5 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { truckNumber: '121' }, given: { truckNumber: '121' } });
    // The type alone too: corrected on the recovery driver first, then here.
    await send('patch', `/${id}/drivers/${driver}/given`, { ...giving({ take: undefined, brokerOk: true }), phone: '(202) 555-0127', truckNumber: '121', truckType: 'PICKUP', version: 6 }, 200);
    await send('patch', `/${id}`, { ...corrected, truckType: 'PICKUP', version: 7 }, 200); expect((await get(`/${id}`)).recovery.truckType).toBe('PICKUP');
    // The same number on a truck of the driver's own is another truck.
    const mine = await asked({ truckNumber: '112' }); await send('post', `/${mine.id}/drivers/${mine.driver}/give`, { ...giving(), version: 3 }, 200);
    await send('patch', `/${mine.id}`, { ...corrected, version: 4 }, 200);
    expect(await get(`/${mine.id}`)).toMatchObject({ recovery: { truckNumber: '121' }, given: { truckNumber: '112' } });
  });

  it('puts a load back after a second stop: only the last driver’s part is undone', async () => {
    const { id, driver } = await given(); await send('post', `/${id}/drivers/${driver}/stopped`, { ...stop(), version: 4 }, 200);
    const max = (await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Max Birch', truckNumber: '77', phone: '(202) 555-0140', pay: '1700' }), version: 5 }, 200)).body.driverId as string;
    await send('post', `/${id}/drivers/${max}/give`, { ...giving({ take: 'STOPPED', pay: '1700' }), version: 6 }, 200);
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 7 }, 200); await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: 8 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { status: 'ON_THE_WAY', milesDriven: 500, stoppedAt: 'Des Moines, IA' }, given: { id: max, miles: null, payCents: null, truckNumber: '207' }, earlier: [{ id: driver, miles: 200, payCents: 120000 }], offer: { milesLeft: 300 } });
    expect(await db.query(`SELECT name FROM load_recovery_drivers WHERE "recoveryId" = $1 AND "truckNumber" = '207' AND "busyAt" IS NOT NULL AND "freeAt" IS NULL`, [id])).toEqual([{ name: 'Max Birch' }]);
  });

  it('lets the first driver go on after another one stopped, and keeps their pay by miles when they finish', async () => {
    const { id, driver } = await given(), at = `/${id}/first-continues`; await send('post', `/${id}/drivers/${driver}/stopped`, { ...stop(), version: 4 }, 200);
    // The broker's papers have Jo's truck and MC now.
    await refused400(id, 'post', '/first-continues', { ...going(), version: 5 }, 'Ask the broker'); await send('post', at, { ...going({ brokerOk: true }), version: 5 }, 200);
    const again = (miles: string) => ({ ...stop({ pay: undefined, miles }), version: 6 });
    await refused400(id, 'post', '/first-stopped', again('800'), 'from 500 to 799'); await refused400(id, 'post', '/not-delivered', { reason: 'Lost', miles: '801', version: 6 }, 'from 500 to 800');
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 6 }, 200);
    expect(await get(`/${id}`)).toMatchObject({ recovery: { status: 'AMOUNTS', milesDriven: 800 }, firstPayCents: 400000, earlier: [{ miles: 200, payCents: 120000 }], driving: { name: 'Sam Rivera' } });
  });

  it('ends a load a carrier has: every mile left and its price, or what it drove', async () => {
    const carried = async () => { const { id } = await asked(); await send('post', `/${id}/carrier`, { ...carrying(), version: 3 }, 200); return id; };
    const id = await carried(); await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 4 }, 200);
    expect((await get(`/${id}`)).given).toMatchObject({ kind: 'CARRIER', miles: 500, payCents: 160000 });
    await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: 5 }, 200); expect(await get(`/${id}`)).toMatchObject({ recovery: { status: 'ON_THE_WAY' }, given: { kind: 'CARRIER', miles: null, payCents: null } });
    await refused400(id, 'post', '/not-delivered', { reason: 'Lost', version: 6 }, 'the carrier drove');
    await send('post', `/${id}/not-delivered`, { reason: 'Lost', miles: '100', pay: '320', version: 6 }, 200); expect((await get(`/${id}`)).given).toMatchObject({ miles: 100, payCents: 32000 });
  });

  it('refuses each step in a state it isn’t for, and an older version everywhere', async () => {
    const { id: waiting } = await reported(), { id, driver } = await given(), { id: other, driver: theirs } = await asked();
    for (const [path, body] of [['/first-continues', going()], ['/carrier', carrying()]] as [string, Row][]) expect((await refused(waiting, 'post', path, { ...body, version: 1 })).body).toMatchObject({ message: 'Press Start to work on it first.' });
    await refused(id, 'post', '/first-stopped', { ...stop({ pay: undefined }), version: 4 }); await refused(id, 'patch', '/first-continues', { ...going(), version: 4 });
    for (const [path, body] of [['stopped', stop()], ['did-not-go', { reason: 'No' }]] as [string, Row][]) await refused(id, 'post', `/drivers/${theirs}/${path}`, { ...body, version: 4 });
    const stale = (recovery: string, method: 'post' | 'patch', path: string, body: Row) => expectStaleVersion(() => agents.gm[method](`/api/load-recoveries/${recovery}${path}`).set(headers).send({ ...body, version: 1 }), () => get(`/${recovery}`));
    await stale(id, 'post', `/drivers/${driver}/did-not-go`, { reason: 'No' }); await stale(other, 'post', '/first-continues', going()); await stale(other, 'post', '/carrier', carrying());
    // Two people at once: one has the load, the other is told it changed.
    const both = await Promise.all([agents.riley.post(`/api/load-recoveries/${other}/carrier`).set(headers).send({ ...carrying(), version: 3 }), agents.gm.post(`/api/load-recoveries/${other}/drivers/${theirs}/give`).set(headers).send({ ...giving(), version: 3 })]);
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]);
    expect(await db.query(`SELECT count(*)::int AS n FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind IN ('RECOVERY', 'CARRIER') AND outcome IS NULL`, [other])).toEqual([{ n: 1 }]);
    const { id: third } = await asked(); await send('post', `/${third}/carrier`, { ...carrying(), version: 3 }, 200); const carrier = (await get(`/${third}`)).given.id as string;
    await stale(third, 'patch', `/drivers/${carrier}/carrier`, carrying()); await send('post', `/${third}/drivers/${carrier}/did-not-go`, { reason: 'Never came', version: 4 }, 200);
    await refused(third, 'patch', `/drivers/${carrier}/carrier`, { ...carrying(), version: 5 });
    await send('post', `/${third}/first-continues`, { ...going(), version: 5 }, 200); await stale(third, 'patch', '/first-continues', going()); await stale(third, 'post', '/first-stopped', stop({ pay: undefined }));
    await send('post', `/${third}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 6 }, 200); await stale(third, 'post', '/put-back', { reason: 'No' });
  });

  it('allows one driver or carrier with the load at a time, in the database too', async () => {
    const { id } = await given();
    await expect(db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name) VALUES ($1, 'CARRIER', 'Granite Haul')`, [id])).rejects.toThrow('UQ_load_recovery_drivers_holder');
  });

  it('estimates from the first price and miles on, saves nothing worked out, and answers what is typed without saving it', async () => {
    const { id, driver } = await given();
    expect(gets(await money(id))).toEqual([160000, 340000]);
    const typed = amounts(driver, { costs: [PARKING, TOW], broker: AGREED });
    const worked = (await send('post', `/${id}/amounts/calculate`, { ...typed, version: 1 }, 200)).body;
    expect([gets(worked), worked.amounts.companyPaysCents, worked.amounts.billsCents, worked.amounts.outCents, worked.amounts.inCents]).toEqual([[204000, 340000], 60000, 66000, 610000, 610000]);
    // Half-typed: an empty amount counts as nothing, and no price works nothing out.
    expect(gets((await send('post', `/${id}/amounts/calculate`, { ...amounts(driver, { costs: [{ kind: 'TOW', amount: null, who: 'FIRST' }] }), version: 1 }, 200)).body)).toEqual([160000, 340000]);
    expect((await send('post', `/${id}/amounts/calculate`, { ...amounts(driver, { price: null }), version: 1 }, 200)).body.amounts).toBeNull();
    expect(await version(id)).toBe(4); expect((await money(id)).costs).toEqual([]);
    // Every mile given to the first driver leaves none for whoever is driving.
    expect((await send('post', `/${id}/amounts/calculate`, { ...amounts(driver, { milesDriven: '1000' }), version: 1 }, 200)).body).toEqual({ split: null, amounts: null, milesOff: 0 });
    // Finding a driver: the miles left belong to nobody yet.
    const other = await asked(); expect((await money(other.id)).amounts).toMatchObject({ notYet: { miles: 500, payCents: 250000 }, people: [{ getsCents: 250000 }] });
    const none = await start(); expect((await money(none.id)).amounts).toBeNull();
  });

  it('saves costs and who pays, says each one in the history with why, and hides a removed one', async () => {
    const { id, driver } = await given();
    await save(id, amounts(driver, { costs: [PARKING, TOW] }));
    let now = await money(id); expect(now.costs).toMatchObject([{ kind: 'PARKING', amountCents: 6000, who: 'FIRST', reason: null }, { kind: 'TOW', amountCents: 60000, who: 'COMPANY', reason: TOW.reason }]);
    expect(gets(now)).toEqual([154000, 340000]);
    expect((await history(id)).map((event: Row) => [event.metadata, event.body])).toEqual([[{ what: 'COST', change: 'ADDED', costId: now.costs[1].id, cost: 'TOW', amountCents: 60000, who: 'COMPANY' }, TOW.reason], [{ what: 'COST', change: 'ADDED', costId: now.costs[0].id, cost: 'PARKING', amountCents: 6000, who: 'FIRST' }, null]]);
    // The same again changes nothing.
    const kept = [{ ...PARKING, id: now.costs[0].id }, { ...TOW, id: now.costs[1].id }], before = await version(id);
    await save(id, amounts(driver, { costs: kept })); expect(await version(id)).toBe(before);
    await save(id, amounts(driver, { costs: [{ ...kept[1], who: 'FIRST', reason: 'not kept', amount: '650' }, { kind: 'OTHER', name: 'Lumper', amount: '85.50', who: 'OWNER', reason: 'Their trailer' }] }));
    now = await money(id); expect(now.costs).toMatchObject([{ kind: 'TOW', who: 'FIRST', reason: null, amountCents: 65000 }, { kind: 'OTHER', name: 'Lumper', who: 'OWNER' }]); expect(now.amounts.ownerPaysCents).toBe(8550);
    const lines = (await history(id)).slice(0, 3); expect(lines.map((event: Row) => (event.metadata as Row).change)).toEqual(['REMOVED', 'ADDED', 'MOVED']); expect(lines[2].metadata).toMatchObject({ wasCents: 60000, amountCents: 65000, who: 'FIRST' });
    expect(JSON.stringify(await history(id))).not.toContain('Lumper');
    const [gone] = await db.query(`SELECT kind, "amountCents", "removedAt", "removedBy" FROM load_recovery_costs WHERE "removedAt" IS NOT NULL`); expect(gone).toMatchObject({ kind: 'PARKING', amountCents: 6000, removedBy: users.riley.id });
    // Its name and why go with it.
    await save(id, amounts(driver)); expect(await db.query(`SELECT name, reason FROM load_recovery_costs WHERE kind = 'OTHER'`)).toEqual([{ name: null, reason: null }]);
    // Removed since: it can't be saved again, nor another load's, nor another load's driver.
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { costs: [kept[0]] }), version: await version(id) }, 'already removed');
    const other = await given(); await save(other.id, amounts(other.driver, { costs: [PARKING] })); const [theirs] = (await money(other.id)).costs;
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { costs: [{ ...PARKING, id: theirs.id }] }), version: await version(id) }, 'already removed'); await refused(id, 'patch', '/amounts', { ...amounts(other.driver), version: await version(id) });
    expect((await money(other.id)).costs).toEqual([theirs]);
  });

  it('moves the extra pay, a saving and the empty miles with a reason, and forgets a choice once there is nothing to choose about', async () => {
    const { id, driver } = await given(), moved = { about: 'EXTRA', driverId: driver, who: 'COMPANY', reason: 'We asked for a team' };
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { choices: [{ ...moved, reason: '' }] }), version: 4 }, 'Say why the company pays it.');
    await save(id, amounts(driver, { choices: [moved, { about: 'EMPTY', driverId: driver, who: 'FIRST' }] }));
    let now = await money(id); expect(now.choices).toEqual([moved]); expect([gets(now), now.amounts.companyPaysCents]).toEqual([[210000, 340000], 50000]);
    expect((await history(id))[0]).toMatchObject({ body: moved.reason, driver: 'Jo Kim', metadata: { what: 'CHOICE', about: 'EXTRA', amountCents: 50000, who: 'COMPANY' } });
    // Jo takes less now: there is no extra pay, and its reason goes.
    await save(id, amounts(driver, { choices: [moved, { about: 'SAVED', driverId: driver, who: 'COMPANY', reason: 'We asked for a team' }] }, { pay: '2200' }));
    now = await money(id); expect(now.choices).toMatchObject([{ about: 'SAVED', who: 'COMPANY' }]); expect([gets(now), now.amounts.companyGetsCents]).toEqual([[210000, 260000], 30000]);
    await save(id, amounts(driver, {}, { pay: '2200' })); now = await money(id); expect([now.choices, gets(now)[0]]).toEqual([[], 240000]);
    expect((await history(id))[0].metadata).toMatchObject({ about: 'SAVED', who: 'FIRST', amountCents: 30000 });
  });

  it('moves the empty miles to the company, and keeps zero empty miles as none', async () => {
    const { id, driver } = await given(), moved = { about: 'EMPTY', driverId: driver, who: 'COMPANY', reason: 'We sent them' };
    await save(id, amounts(driver, { choices: [moved] })); const now = await money(id); expect([gets(now), now.amounts.companyPaysCents, now.choices]).toEqual([[200000, 340000], 40000, [moved]]);
    // Zero typed is none, so saving the same again says nothing and moves nothing.
    const none = await given({ emptyMiles: '0', emptyRate: null }), at = await version(none.id); await save(none.id, amounts(none.driver, {}, { emptyMiles: '', emptyRate: '' })); expect(await version(none.id)).toBe(at);
  });

  it('forgets a choice as soon as any change leaves nothing to choose about, so it can’t come back with another amount', async () => {
    const why = 'We asked for a team', extra = (driver: string) => [{ about: 'EXTRA', driverId: driver, who: 'COMPANY', reason: why }], phone = '(202) 555-0127';
    const change = (over: Row) => ({ ...giving(over), take: undefined, phone, truckNumber: '207', truckType: 'SEMI' });
    // Jo is paid $3,000, $500 over the pay by miles, and $400 for empty miles.
    for (const [method, path, body] of [['patch', '/drivers/:id/given', change({ pay: '2400' })], ['patch', '/price-miles', { ...trip(), price: '6000' }], ['post', '/drivers/:id/stopped', stop({ pay: '1000' })], ['post', '/not-delivered', { reason: 'Lost', miles: '200', pay: '1000' }]] as ['post' | 'patch', string, Row][]) {
      const { id, driver } = await given(); await save(id, amounts(driver, { choices: extra(driver) })); expect((await money(id)).choices).toHaveLength(1);
      await send(method, `/${id}${path.replace(':id', driver)}`, { ...body, version: await version(id) }, 200); expect([path, (await money(id)).choices]).toEqual([path, []]);
    }
    const { id, driver } = await given(); await save(id, amounts(driver, { choices: [...extra(driver), { about: 'EMPTY', driverId: driver, who: 'COMPANY', reason: why }] }));
    await send('patch', `/${id}/drivers/${driver}/given`, { ...change({ pay: '2400', emptyMiles: '', emptyRate: null }), version: await version(id) }, 200); expect((await money(id)).choices).toEqual([]);
    await send('patch', `/${id}/drivers/${driver}/given`, { ...change({}), version: await version(id) }, 200); const now = await money(id); expect([gets(now), now.amounts.companyPaysCents]).toEqual([[160000, 340000], 0]);
    // $300 is left of the broker's $500 until Jo gets the load with $900 of extra pay and empty miles.
    const finding = await asked(); await save(finding.id, amounts(null, { costs: [{ ...PARKING, amount: '200' }], broker: AGREED, choices: [{ about: 'BROKER_LEFT', who: 'COMPANY', reason: why }] })); expect((await money(finding.id)).choices).toHaveLength(1);
    await send('post', `/${finding.id}/drivers/${finding.driver}/give`, { ...giving(), version: await version(finding.id) }, 200); expect((await money(finding.id)).choices).toEqual([]);
    // What is left of the broker's money: $1,200 for $900 of costs, then $900.
    await save(id, amounts(driver, { broker: { ...AGREED, agreed: '1200' }, choices: [{ about: 'BROKER_LEFT', who: 'COMPANY', reason: why }] })); await send('patch', `/${id}/broker`, { ...AGREED, agreed: '900', version: await version(id) }, 200); expect((await money(id)).choices).toEqual([]);
  });

  it('works out two recovery drivers, and the first driver driving on, as the rules sheet’s examples', async () => {
    const { id, driver } = await given(); await send('post', `/${id}/drivers/${driver}/stopped`, { ...stop(), version: 4 }, 200);
    const drew = (await send('post', `/${id}/drivers`, { ...jo({ driverName: 'Drew Cole', phone: '(202) 555-0128', truckNumber: '209', pay: '1500' }), version: 5 }, 200)).body.driverId as string;
    await send('post', `/${id}/drivers/${drew}/give`, { ...giving({ pay: '1500', emptyMiles: '', emptyRate: null }), version: 6 }, 200);
    const lines = [{ id: driver, miles: '200', pay: '1200' }, { id: drew, pay: '1500' }]; await save(id, amounts(null, { drivers: lines, costs: [{ kind: 'REPAIR', amount: '300', who: driver, reason: 'Jo’s own truck' }] }));
    expect(gets(await money(id))).toEqual([230000, 90000, 150000]);
    const on = await given(); await send('post', `/${on.id}/drivers/${on.driver}/stopped`, { ...stop(), version: 4 }, 200); await save(on.id, amounts(on.driver, {}, { miles: '200', pay: '1200', emptyMiles: null, emptyRate: null }));
    await send('post', `/${on.id}/first-continues`, { ...going({ brokerOk: true }), version: await version(on.id) }, 200); expect(gets(await money(on.id))).toEqual([380000, 120000]);
  });

  it('keeps a percent of the pay agreed from Give the load on, also for the part a driver is paid', async () => {
    const { id, driver } = await asked(), body = { ...giving({ pay: '4000', emptyMiles: '', keeps: '35' }), version: 3 };
    expect((await send('post', `/${id}/calculate`, { pay: '4000', keeps: '35%' }, 200)).body).toMatchObject({ keepsCents: 140000, driverCents: 260000, extraCents: 150000 });
    for (const keeps of ['0', '100', '12.5', 'a third']) await send('post', `/${id}/drivers/${driver}/give`, { ...body, keeps }, 400);
    await send('post', `/${id}/drivers/${driver}/give`, body, 200);
    let now = await money(id); expect([gets(now), now.amounts.companyKeepsCents]).toEqual([[100000, 260000], 140000]);
    await send('patch', `/${id}/drivers/${driver}/given`, { ...giving({ pay: '4000', emptyMiles: '', keeps: '30' }), take: undefined, phone: '(202) 555-0127', truckNumber: '207', truckType: 'SEMI', version: 4 }, 200);
    expect((await get(`/${id}`)).events[0].metadata.fields).toEqual(['keepsPercent']);
    await send('post', `/${id}/drivers/${driver}/stopped`, { ...stop({ pay: '1600' }), version: 5 }, 200);
    now = await money(id); expect([gets(now), now.amounts.companyKeepsCents, now.amounts.notYet.payCents]).toEqual([[190000, 112000], 48000, 150000]);
  });

  it('lets only a recovery driver who stopped pay a cost, and corrects their miles and pay while the next driver is found', async () => {
    const { id, driver } = await given(), repair = { kind: 'REPAIR', amount: '300', who: driver, reason: 'Jo’s own truck' };
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { costs: [repair] }), version: 4 }, 'recovery driver who stopped');
    await send('post', `/${id}/drivers/${driver}/stopped`, { ...stop(), version: 4 }, 200);
    const terms = { miles: '250', pay: '1500', emptyMiles: null, emptyRate: null };
    await save(id, amounts(driver, { costs: [repair] }, terms));
    const now = await get(`/${id}`); expect(now.offer.milesLeft).toBe(250); expect(now.earlier[0]).toMatchObject({ miles: 250, payCents: 150000, agreedCents: 300000 }); expect(gets(now.money)).toEqual([225000, 120000]);
    expect(now.events.slice(0, 2)).toMatchObject([{ payer: 'Jo Kim', metadata: { cost: 'REPAIR', who: 'DRIVER', payerId: driver } }, { driver: 'Jo Kim', metadata: { what: 'DRIVER', fields: ['miles', 'agreedCents', 'emptyMiles', 'emptyRateCents'], payCents: 150000 } }]);
    // Their own extra pay is never theirs to pay, and a driver only asked is nobody here.
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { choices: [{ about: 'EXTRA', driverId: driver, who: driver, reason: 'No' }] }, terms), version: now.recovery.version }, 'another recovery driver');
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, {}, { ...terms, miles: '500' }), version: now.recovery.version }, 'fewer than the whole trip');
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { price: null }, terms), version: now.recovery.version }, 'can’t be empty');
    await refused(id, 'patch', '/amounts', { ...amounts(null), version: now.recovery.version });
  });

  it('records what the broker was asked and answered, counts only what they agreed to, and asks who gets what is left', async () => {
    const { id, driver } = await given(), at = '2026-01-02T15:20:00.000Z';
    await send('patch', `/${id}/broker`, { answer: 'ASKED', asked: '800', askedAt: at, version: 4 }, 200);
    let now = await money(id); expect([now.broker, gets(now)]).toMatchObject([{ answer: 'ASKED', askedCents: 80000, askedAt: at }, [160000, 340000]]);
    await refused400(id, 'patch', '/broker', { answer: 'AGREED', version: 5 }, 'Type who agreed.');
    await refused400(id, 'patch', '/broker', { ...AGREED, answeredAt: new Date(Date.now() + 3_600_000).toISOString(), version: 5 }, 'hasn’t come yet');
    await send('patch', `/${id}/broker`, { ...AGREED, agreed: '1200', version: 5 }, 200);
    now = await money(id); expect(now.broker).toMatchObject({ answer: 'AGREED', askedAt: at, agreedBy: 'Lee Park' }); expect([gets(now)[0], now.amounts.broker.leftCents, now.amounts.undecidedCents]).toEqual([250000, 30000, 30000]);
    expect((await get(`/${id}`)).events.slice(0, 2)).toMatchObject([{ kind: 'BROKER_ANSWERED', metadata: { answer: 'AGREED', agreedCents: 120000 } }, { kind: 'BROKER_ASKED', metadata: { askedCents: 80000 } }]);
    expect(JSON.stringify((await get(`/${id}`)).events)).not.toContain('Lee Park');
    await expectStaleVersion(() => agents.gm.patch(`/api/load-recoveries/${id}/broker`).set(headers).send({ ...AGREED, version: 5 }), () => get(`/${id}`));
    await refused400(id, 'patch', '/broker', { ...AGREED, agreedBy: 'SSN 123-45-6789', version: 6 }, 'Social Security'); await refused400(id, 'patch', '/broker', { ...AGREED, answeredAt: '2026-01-02T10', version: 6 }, 'Type the day and time.');
    const broker = { ...AGREED, agreed: '1200' }, left = (who: string, reason?: string) => ({ broker, choices: [{ about: 'BROKER_LEFT', who, reason }] });
    await save(id, amounts(driver, left('FIRST'))); expect(gets(await money(id))[0]).toBe(280000);
    await save(id, amounts(driver, left(driver, 'Drove all night'))); expect(gets(await money(id))).toEqual([250000, 370000]);
    await save(id, amounts(driver, { broker, choices: [{ about: 'BROKER', who: driver, reason: 'Drove all night' }] })); expect(gets(await money(id))).toEqual([160000, 460000]);
    // They took it back: nothing is counted, and what was chosen about it goes.
    await send('patch', `/${id}/broker`, { answer: 'REFUSED', answeredAt: at, version: await version(id) }, 200);
    now = await money(id); expect([now.choices, now.broker.agreedCents, gets(now)]).toEqual([[], null, [160000, 340000]]);
    // Jo had it and didn't go: nothing stays chosen for them.
    await save(id, amounts(driver, { broker, choices: [{ about: 'BROKER', who: driver, reason: 'Drove all night' }] }));
    await send('post', `/${id}/drivers/${driver}/did-not-go`, { reason: 'Changed their mind', version: await version(id) }, 200);
    now = await money(id); expect([now.choices, gets(now)]).toEqual([[], [250000]]);
  });

  it('works out a load that wasn’t delivered: the rate cut, the miles nobody drove, and who gets what the broker still pays', async () => {
    const { id, driver } = await given();
    await send('post', `/${id}/not-delivered`, { reason: 'The broker cancelled it', miles: '200', pay: '1200', version: 4 }, 200);
    const terms = { miles: '200', pay: '1200', emptyMiles: '', emptyRate: '' }, cut = (amount: string) => ({ kind: 'RATE_CUT', amount, who: 'FIRST' });
    await refused400(id, 'patch', '/amounts', { ...amounts(driver, { costs: [cut('4000'), cut('1000.01')] }, terms), version: 5 }, 'more than the load’s price');
    await save(id, amounts(driver, { costs: [cut('5000')] }, terms));
    let now = await money(id); expect([gets(now), now.amounts.nobodyDrove]).toEqual([[-120000, 120000], { miles: 300, payCents: 150000, offCents: 150000, leftCents: 0 }]);
    const [{ id: costId }] = now.costs;
    await save(id, amounts(driver, { costs: [{ ...cut('500'), id: costId }] }, terms)); expect((await money(id)).amounts.undecidedCents).toBe(100000);
    await save(id, amounts(driver, { costs: [{ ...cut('500'), id: costId }], choices: [{ about: 'NOBODY_DROVE', who: 'COMPANY', reason: 'Sam is paid for their miles' }] }, terms));
    now = await money(id); expect([now.amounts.undecidedCents, now.amounts.companyGetsCents]).toEqual([0, 100000]);
    // Put back: someone drives those miles after all, so the answer about them goes.
    await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: await version(id) }, 200); expect((await money(id)).choices).toEqual([]);
  });

  it('corrects the price, miles and pay after delivery, and works nothing out while the miles don’t add up', async () => {
    const { id, driver } = await given();
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 4 }, 200);
    await save(id, amounts(driver, {}, { miles: '400' })); let now = await money(id); expect([now.amounts, now.milesOff]).toEqual([null, 100]);
    await save(id, amounts(driver, { milesDriven: '600' }, { miles: '400', pay: '2800' })); now = await get(`/${id}`);
    expect(now.given).toMatchObject({ agreedCents: 280000, payCents: 280000, miles: 400 }); expect([gets(now.money), now.money.milesOff]).toEqual([[180000, 320000], null]);
    // Put back, the correction of the pay stays.
    await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: await version(id) }, 200); now = await get(`/${id}`); expect(now.given).toMatchObject({ agreedCents: 280000, payCents: null, miles: null });
    // Every mile typed for the first driver leaves none for Jo, who would be paid for nothing at the next delivery.
    await send('post', `/${id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: await version(id) }, 200); await save(id, amounts(driver, { milesDriven: '1000' }, { miles: '0' }));
    expect((await refused(id, 'post', '/put-back', { reason: 'Wrong load', version: await version(id) }) as unknown as { body: Row }).body.message).toBe('No miles of the whole trip would be left to drive. Correct the miles in Edit amounts first.');
    await save(id, amounts(driver, {}, { miles: '500' })); await send('post', `/${id}/put-back`, { reason: 'Wrong load', version: await version(id) }, 200);
  });

  it('gives the first driver what is saved on a carrier, which has no percent, no empty miles and no part in who pays', async () => {
    const { id } = await asked(); await send('post', `/${id}/carrier`, { ...carrying(), version: 3 }, 200);
    const [{ id: carrier }] = [(await get(`/${id}`)).given]; expect((await money(id)).amounts).toMatchObject({ carriersCents: 160000, people: [{ getsCents: 340000 }] });
    const terms = { pay: '1600', emptyMiles: null, emptyRate: null }, v = await version(id);
    await refused400(id, 'patch', '/amounts', { ...amounts(carrier, {}, { ...terms, keeps: '10' }), version: v }, 'no percent');
    await refused400(id, 'patch', '/amounts', { ...amounts(carrier, { broker: AGREED, choices: [{ about: 'BROKER', who: carrier, reason: 'No' }] }, terms), version: v }, 'can get it');
    await refused400(id, 'patch', '/amounts', { ...amounts(carrier, { costs: [{ ...TOW, who: carrier }] }, terms), version: v }, 'can pay a cost');
    // Moved to the company, then the price comes to the pay by miles: nothing is saved, and the choice goes.
    await save(id, amounts(carrier, { choices: [{ about: 'SAVED', driverId: carrier, who: 'COMPANY', reason: 'Our agreement' }] }, { ...terms, pay: '1700' })); expect((await history(id))[0].metadata).toMatchObject({ about: 'SAVED', carrier: true }); expect((await history(id))[1].metadata).toMatchObject({ what: 'DRIVER', carrier: true, payCents: 170000 });
    await send('patch', `/${id}/drivers/${carrier}/carrier`, { ...carrying({ price: '2500' }), version: await version(id) }, 200); expect((await money(id)).choices).toEqual([]);
  });

  it('refuses the amounts in a state they aren’t for, an older version, an SSN and too many costs, and keeps a load with costs from being not needed', async () => {
    const report = await reported(); for (const path of ['/amounts', '/broker']) await refused(report.id, 'patch', path, { ...(path === '/amounts' ? amounts(null) : NOT_ASKED), version: 1 });
    const { id } = await asked(); await refused(id, 'patch', '/amounts', { ...amounts(null), version: 2 });
    await refused400(id, 'patch', '/amounts', { ...amounts(null, { costs: [{ ...TOW, reason: 'SSN 123-45-6789' }] }), version: 3 }, 'Social Security');
    await refused400(id, 'patch', '/amounts', { ...amounts(null, { costs: [{ kind: 'OTHER', name: 'SSN 123-45-6789', amount: '5', who: 'FIRST' }] }), version: 3 }, 'Social Security');
    await db.query(`UPDATE load_recoveries SET status = 'FINISHED' WHERE id = $1`, [id]); for (const [path, body] of [['/amounts', amounts(null)], ['/broker', AGREED]] as [string, Row][]) await refused(id, 'patch', path, { ...body, version: 3 });
    await db.query(`UPDATE load_recoveries SET status = 'FINDING' WHERE id = $1`, [id]);
    await refused400(id, 'patch', '/amounts', { ...amounts(null, { costs: Array(21).fill(PARKING) }), version: 3 }, 'up to 20 costs');
    await refused400(id, 'patch', '/amounts', { ...amounts(null, { costs: [{ ...PARKING, amount: null }, { kind: 'OTHER', amount: '5', who: 'FIRST' }, { ...TOW, reason: '' }] }), version: 3 }, 'Type the amount of every cost.","Name the other cost.","Say why');
    await save(id, amounts(null, { costs: [PARKING] })); expect((await get(`/${id}`)).can.notNeeded).toBe(false);
    await refused(id, 'post', '/not-needed', { reason: 'Repaired', version: await version(id) });
    await save(id, amounts(null)); await send('post', `/${id}/not-needed`, { reason: 'Repaired', version: await version(id) }, 200);
    await refused(id, 'patch', '/amounts', { ...amounts(null), version: await version(id) });
  });

  it('clears why a cost was moved from the cost too, so an Edit amounts opened before can’t bring it back', async () => {
    const { id, driver } = await given(); await save(id, amounts(driver, { costs: [TOW], choices: [{ about: 'EXTRA', driverId: driver, who: 'COMPANY', reason: 'Says they were ill' }] }));
    const opened = await version(id), [extra, tow] = await history(id);
    await send('post', `/${id}/notes/clear`, { eventId: tow.id, reason: 'Medical details' }, 200); await send('post', `/${id}/notes/clear`, { eventId: extra.id, reason: 'Medical details' }, 200);
    const now = await money(id); expect([now.costs[0].reason, now.choices[0].reason, now.costs[0].who]).toEqual([null, null, 'COMPANY']); expect(await version(id)).toBe(opened + 2);
    await refused(id, 'patch', '/amounts', { ...amounts(driver), version: opened });
    expect(JSON.stringify(await db.query('SELECT * FROM load_recovery_costs, load_recovery_choices'))).not.toContain('ill');
  });

  /** Edit amounts once the load ended: Jo's miles are typed too. */
  const ended = (jo: string, over: Row = {}, terms: Row = {}) => amounts(jo, over, { miles: '500', ...terms });
  const PAST = '2026-01-02T16:10:00.000Z', delivered = async (over: Row = {}, terms: Row = {}) => { const made = await given(); await send('post', `/${made.id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: 4 }, 200); await save(made.id, ended(made.driver, { costs: [PARKING, TOW], broker: AGREED, ...over }, terms)); return made; };
  const approve = async (id: string, status = 200, over: Row = {}, key: Key = 'riley') => (await send('post', `/${id}/approve`, { version: await version(id), ...over }, status, key)).body;
  const reopen = async (id: string, reason = 'Hotel bill came late', key: Key = 'riley') => (await send('post', `/${id}/reopen`, { version: await version(id), reason }, 200, key)).body;
  const told = async (id: string, over: Row = {}) => { const newest = (await get(`/${id}`)).approvals.at(-1); const driverId = over.driverId ?? newest.tell[0].driverId; return { approvalId: newest.id, driverId, toldVersion: newest.tell.find((one: Row) => one.driverId === driverId)?.told?.version ?? 0, toldAt: new Date().toISOString(), how: 'PHONE', ...over }; };
  const stored = () => db.query('SELECT number, content, "approvedBy" FROM load_recovery_approvals ORDER BY number');
  const HOTEL = { kind: 'HOTEL', amount: '300', who: 'FIRST' };
  /** Edit amounts again with the saved costs, and more. */
  const more = async (id: string, driver: string, costs: Row[], over: Row = {}) => save(id, ended(driver, { broker: AGREED, ...over, costs: [...(await money(id)).costs.map((cost: Row) => ({ id: cost.id, kind: cost.kind, name: cost.name, amount: String(Number(cost.amountCents) / 100), who: cost.who, reason: cost.reason })), ...costs] }));

  it('approves the amounts as a numbered copy, finishes the recovery, and refuses every change of it but reopening', async () => {
    const { id, driver } = await delivered(), draft = await get(`/${id}`);
    expect([draft.can, draft.missing, draft.approvals, draft.changes, draft.recovery.approvals]).toEqual([expect.objectContaining({ approve: true, editAmounts: true, reopen: false, putBack: expect.anything() }), [], [], null, 0]);
    await approve(id); const page = await get(`/${id}`), [approval] = page.approvals;
    expect(page.recovery).toMatchObject({ status: 'FINISHED', approvals: 1 }); expect(page.can).toMatchObject({ approve: false, editAmounts: false, reopen: true, putBack: null });
    expect(approval).toMatchObject({ number: 1, by: 'Riley Stone', priceCents: 500000, wholeMiles: 1000, milesDriven: 500, amounts: draft.money.amounts, broker: { answer: 'AGREED', agreedCents: 50000 }, drivers: [{ id: driver, miles: 500, payCents: 300000, emptyMiles: 80, emptyRateCents: 500 }] });
    expect(approval.costs.map((cost: Row) => [cost.kind, cost.amountCents, cost.who, cost.reason, cost.addedBy])).toEqual([['PARKING', 6000, 'FIRST', null, users.riley.id], ['TOW', 60000, 'COMPANY', TOW.reason, users.riley.id]]);
    expect(page.money.amounts).toEqual(draft.money.amounts); expect(gets(page.money)).toEqual([204000, 340000]);
    expect([page.events[0].kind, page.events[0].metadata]).toEqual(['APPROVED', { approval: 1 }]);
    // No name is kept in it: a driver's row says who they are.
    expect(JSON.stringify(await stored())).not.toMatch(/Rivera|Kim/);
    for (const [method, path, body] of [['patch', '/amounts', amounts(driver)], ['patch', '/broker', AGREED], ['patch', '', form()], ['patch', '/price-miles', trip()], ['post', '/put-back', { reason: 'No' }], ['post', '/approve', {}], ['post', '/delivered', { deliveredAt: '2026-01-02T08:00' }], ['post', '/not-delivered', { reason: 'No' }], ['post', '/not-needed', { reason: 'No' }],
      ['post', '/start', {}], ['post', '/drivers', jo()], ['post', `/drivers/${driver}/stopped`, stop()]] as ['post' | 'patch', string, Row][]) await refused(id, method, path, { ...body, version: page.recovery.version });
    expect(await stored()).toHaveLength(1);
    await send('post', `/${id}/notes`, { note: 'Fictional' }, 200); await send('post', `/${id}/manager`, { version: page.recovery.version }, 200, 'gm');
  });

  it('refuses approving before the load ended, twice, on an older version, and by two people at once', async () => {
    const { id: way } = await given(); await refused(way, 'post', '/approve', { version: 4 }); expect((await get(`/${way}`)).can.approve).toBe(false);
    const { id } = await delivered(), v = await version(id); await refused(id, 'post', '/approve', { version: v - 1 }); await refused(id, 'post', '/reopen', { reason: 'No', version: v });
    const both = await Promise.all((['riley', 'gm'] as Key[]).map(key => agents[key].post(`/api/load-recoveries/${id}/approve`).set(headers).send({ version: v })));
    expect(both.map(answer => answer.status).sort()).toEqual([200, 409]); expect(await stored()).toHaveLength(1);
    // A page from before the approval can't reopen it.
    await refused(id, 'post', '/reopen', { reason: 'No', version: v }); await reopen(id);
  });

  it('approves a load that wasn’t delivered once someone was chosen for what the broker still pays', async () => {
    const { id, driver } = await given(), terms = { miles: '200', pay: '1200', emptyMiles: '', emptyRate: '' }, cut = { kind: 'RATE_CUT', amount: '500', who: 'FIRST' };
    await send('post', `/${id}/not-delivered`, { reason: 'The broker cancelled it', miles: '200', pay: '1200', version: 4 }, 200); await save(id, amounts(driver, { costs: [cut] }, terms));
    expect((await get(`/${id}`)).missing).toEqual([{ what: 'NOBODY_CHOSEN', about: 'NOBODY_DROVE', driverId: null }]); await refused400(id, 'post', '/approve', { version: await version(id) }, 'Something is missing');
    const [{ id: costId }] = (await money(id)).costs; await save(id, amounts(driver, { costs: [{ ...cut, id: costId }], choices: [{ about: 'NOBODY_DROVE', who: 'COMPANY', reason: 'Sam is paid for their miles' }] }, terms));
    await approve(id); const [one] = (await get(`/${id}`)).approvals; expect(one.amounts).toMatchObject({ companyGetsCents: 100000, undecidedCents: 0, cutCents: 50000, cuts: [{ id: costId, paidCents: 0 }] });
  });

  it('names everything missing before approval, and refuses until it is there', async () => {
    const { id, driver } = await delivered(); const without = form({ loadNumber: '' }); await send('patch', `/${id}`, { ...without, version: await version(id) }, 200);
    const missing = async () => (await get(`/${id}`)).missing.map(({ what }: Row) => what);
    expect(await missing()).toEqual(['LOAD_NUMBER']); await refused400(id, 'post', '/approve', { version: await version(id) }, 'Something is missing');
    await send('patch', `/${id}`, { ...form(), version: await version(id) }, 200); expect(await missing()).toEqual([]);
    await save(id, ended(driver, {}, { miles: '400' })); expect(await missing()).toEqual(['MILES_OFF']); await refused400(id, 'post', '/approve', { version: await version(id) }, 'Something is missing');
    // The broker's money covers the parking and Jo's $900; $40 of it is for nobody yet.
    await save(id, ended(driver, { costs: [PARKING], broker: { ...AGREED, agreed: '1000' } })); expect((await get(`/${id}`)).missing).toEqual([{ what: 'NOBODY_CHOSEN', about: 'BROKER_LEFT', driverId: null }]); await refused400(id, 'post', '/approve', { version: await version(id) }, 'Something is missing');
    // A reason that was cleared must be typed again.
    await save(id, ended(driver, { costs: [TOW], choices: [{ about: 'EXTRA', driverId: driver, who: 'COMPANY', reason: 'We were late' }] })); const written = await history(id), extra = written.find((event: Row) => event.body === 'We were late'), tow = written.find((event: Row) => event.body === TOW.reason);
    for (const event of [extra, tow]) await send('post', `/${id}/notes/clear`, { eventId: event.id, reason: 'Medical details' }, 200);
    expect((await get(`/${id}`)).missing).toEqual([{ what: 'COST_REASON', costId: (await money(id)).costs[0].id }, { what: 'CHOICE_REASON', about: 'EXTRA', driverId: driver }]);
    // Marked as not delivered before anyone typed the price and miles.
    const { id: bare } = await start(); await send('post', `/${bare}/not-delivered`, { reason: 'Cancelled', version: 1 }, 200); expect((await get(`/${bare}`)).missing.map(({ what }: Row) => what)).toEqual(['PRICE', 'WHOLE_MILES', 'MILES_DRIVEN']);
  });

  it('asks before approving without the broker’s answer', async () => {
    const { id } = await delivered({ broker: { answer: 'ASKED', asked: '800', askedAt: PAST } });
    await refused400(id, 'post', '/approve', { version: await version(id) }, 'hasn’t answered'); await approve(id, 200, { withoutBroker: true }); expect((await get(`/${id}`)).approvals[0].broker).toMatchObject({ answer: 'ASKED', askedCents: 80000 });
  });

  it('reopens for a late bill, keeps the first approval as it was, and says who gets what now', async () => {
    const { id, driver } = await delivered(); await approve(id); const [first] = await stored(), busy = () => db.query('SELECT "busyAt", "freeAt" FROM load_recovery_drivers ORDER BY id'), before = await busy();
    await refused400(id, 'post', '/reopen', { version: await version(id), reason: ' ' }, 'Say why'); await reopen(id); expect(await busy()).toEqual(before);
    let page = await get(`/${id}`); expect(page.recovery.status).toBe('AMOUNTS'); expect(page.can).toMatchObject({ approve: true, putBack: null }); expect(page.events[0]).toMatchObject({ kind: 'REOPENED', body: 'Hotel bill came late', clearable: true });
    expect((await refused(id, 'post', '/put-back', { reason: 'No', version: page.recovery.version }) as unknown as { body: Row }).body.message).toContain('approved once');
    await more(id, driver, [HOTEL]); page = await get(`/${id}`);
    const by = Object.fromEntries(page.changes.items.map((one: Row) => [one.id, [one.wasCents, one.nowCents, one.byCents]])); expect([page.changes.since, by]).toEqual([1, { FIRST: [204000, 174000, -30000], [driver]: [340000, 340000, 0], COMPANY_PAYS: [60000, 60000, 0], COMPANY_GETS: [0, 0, 0], OWNER_PAYS: [0, 0, 0] }]);
    await approve(id, 200, {}, 'gm'); page = await get(`/${id}`);
    expect(page.approvals.map((one: Row) => [one.number, one.by])).toEqual([[1, 'Riley Stone'], [2, 'Gale Marsh']]); expect([page.changes.since, page.changes.items[0].byCents, gets(page.money)]).toEqual([1, -30000, [174000, 340000]]); expect((await stored())[0]).toEqual(first);
    expect((await get('?status=FINISHED')).items[0].approvals).toBe(2);
  });

  it('shows a finished recovery’s own amounts, whatever is worked out from its rows later', async () => {
    const { id } = await delivered(); await approve(id); await db.query(`UPDATE load_recovery_costs SET "amountCents" = 1 WHERE "recoveryId" = $1`, [id]);
    expect(gets((await get(`/${id}`)).money)).toEqual([204000, 340000]); expect((await money(id)).costs[0].amountCents).toBe(6000);
  });

  it('records that a driver was told one approval’s amount, and starts again with the next one', async () => {
    const { id, driver } = await delivered(); await approve(id); const said = await told(id), v = await version(id);
    // Jo pays nothing and has no percent, so only Sam is told.
    expect((await get(`/${id}`)).approvals[0].tell).toEqual([{ id: 'FIRST', driverId: said.driverId, told: null }]);
    for (const [over, words] of [[{ driverId: driver }, 'Choose a driver'], [{ toldAt: '2099-01-02T08:00:00.000Z' }, 'hasn’t come yet'], [{ toldAt: PAST }, 'before these amounts were approved'], [{ how: 'FAX' }, 'Choose how'], [{ said: 'a'.repeat(301) }, '300'], [{ said: 'SSN 123-45-6789' }, 'Social Security']] as [Row, string][]) await refused400(id, 'post', '/told', { ...said, ...over }, words);
    await send('post', `/${id}/told`, { ...said, disputed: true, said: 'Says the parking was not theirs.' }, 200);
    let page = await get(`/${id}`); expect(page.approvals[0].tell[0].told).toMatchObject({ how: 'PHONE', disputed: true, said: 'Says the parking was not theirs.', by: 'Riley Stone' }); expect(page.recovery.version).toBe(v);
    expect(page.events[0]).toMatchObject({ kind: 'DRIVER_TOLD', driver: 'Sam Rivera', body: 'Says the parking was not theirs.', metadata: { approval: 1, getsCents: 204000, how: 'PHONE', disputed: true } });
    // The same again is nothing new; a correction is a line of its own, without the same words twice.
    const count = page.events.length; await send('post', `/${id}/told`, { ...said, toldVersion: 1, disputed: true, said: 'Says the parking was not theirs.' }, 200); expect((await get(`/${id}`)).events).toHaveLength(count);
    // A page from before it was recorded can't write over it.
    await refused(id, 'post', '/told', said);
    await send('post', `/${id}/told`, { ...said, toldVersion: 1, how: 'IN_PERSON', disputed: false, said: 'Says the parking was not theirs.' }, 200); expect((await history(id, 'DRIVER_TOLD'))[0]).toMatchObject({ body: null, metadata: { corrected: true, disputed: false } });
    await reopen(id); await refused(id, 'post', '/told', said); await approve(id); await refused(id, 'post', '/told', said);
    page = await get(`/${id}`); expect(page.approvals.map((one: { tell: Row[] }) => !!one.tell[0].told)).toEqual([true, false]);
  });

  it('counts the minute of the approval itself as after it, and not the one before', async () => {
    const { id } = await delivered(); await approve(id); await db.query(`UPDATE load_recovery_approvals SET "approvedAt" = date_trunc('minute', now() - interval '1 hour') + interval '40 seconds'`);
    const said = await told(id), minute = Math.floor(new Date((await get(`/${id}`)).approvals[0].approvedAt).getTime() / 60_000) * 60_000;
    await refused400(id, 'post', '/told', { ...said, toldAt: new Date(minute - 60_000).toISOString() }, 'before these amounts were approved'); await send('post', `/${id}/told`, { ...said, toldAt: new Date(minute).toISOString() }, 200);
  });

  it('never brings back what a driver said once it was cleared, from a dialog opened before', async () => {
    const { id } = await delivered(); await approve(id, 200, {}, 'gm'); await send('post', `/${id}/told`, await told(id, { said: 'Was in hospital' }), 200);
    const opened = await told(id, { how: 'IN_PERSON', said: 'Was in hospital' }), [event] = await history(id, 'DRIVER_TOLD'); await send('post', `/${id}/notes/clear`, { eventId: event.id, reason: 'Medical details' }, 200);
    await refused(id, 'post', '/told', opened); expect(JSON.stringify([await db.query('SELECT * FROM load_recovery_told'), await db.query('SELECT * FROM load_recovery_events')])).not.toContain('hospital');
    await send('post', `/${id}/told`, await told(id, { how: 'IN_PERSON' }), 200);
  });

  it('tells a recovery driver who only pays a small cost, though they owe nothing and nothing is kept from their pay', async () => {
    const { id, driver } = await given(); await send('post', `/${id}/drivers/${driver}/stopped`, stop({ version: 4 }), 200); await send('post', `/${id}/not-delivered`, { reason: 'The broker cancelled it', version: await version(id) }, 200);
    const jo = (await get(`/${id}`)).earlier[0], terms = { miles: String(jo.miles), pay: String(jo.payCents / 100), emptyMiles: '', emptyRate: '' };
    await save(id, amounts(driver, { costs: [{ kind: 'REPAIR', amount: '60', who: driver, reason: 'Their own truck' }], choices: [{ about: 'NOBODY_DROVE', who: 'COMPANY', reason: 'Sam is paid for their miles' }] }, terms)); await approve(id);
    const page = await get(`/${id}`); expect(page.approvals[0].tell.map((one: Row) => one.id)).toEqual(['FIRST', driver]); expect(page.money.amounts.people[1]).toMatchObject({ costsCents: 6000, keptCents: 0 }); expect(page.money.amounts.people[1].getsCents).toBeGreaterThan(0);
    await send('post', `/${id}/told`, await told(id, { driverId: driver }), 200);
  });

  it('tells a recovery driver who has a percent kept, too', async () => {
    const { id, driver } = await delivered({}, { keeps: '35' }); await approve(id); expect((await get(`/${id}`)).approvals[0].tell.map((one: Row) => one.id)).toEqual(['FIRST', driver]);
    await send('post', `/${id}/told`, await told(id, { driverId: driver }), 200); expect((await history(id, 'DRIVER_TOLD'))[0].driver).toBe('Jo Kim');
  });

  it('clears a reason, what a driver said and an Other cost’s name inside approvals, never an amount, and never by who approved', async () => {
    const { id, driver } = await delivered({ costs: [TOW, { kind: 'OTHER', name: 'Taxi for Sam’s wife', amount: '40', who: 'FIRST' }] }); await approve(id); await send('post', `/${id}/told`, await told(id, { said: 'Was in hospital' }), 200);
    await reopen(id); await more(id, driver, [HOTEL]); await approve(id);
    const page = await get(`/${id}`), other = page.money.costs.find((cost: Row) => cost.kind === 'OTHER').id, tow = page.events.find((event: Row) => event.body === TOW.reason), said = page.events.find((event: Row) => event.body === 'Was in hospital'), before = await stored();
    expect([tow.clearable, tow.someoneElse, said.clearable, page.clearNames]).toEqual([false, true, false, []]);
    for (const event of [tow, said]) expect((await refused(id, 'post', '/notes/clear', { eventId: event.id, reason: 'Medical details' }) as unknown as { body: Row }).body.message).toContain('ask another recovery manager'); await refused(id, 'post', `/costs/${other}/clear-name`, { reason: 'A name' });
    const seen = await get(`/${id}`, 'gm'); expect([seen.clearNames, seen.events.find((event: Row) => event.id === tow.id).clearable]).toEqual([[other], true]);
    for (const event of [tow, said]) await send('post', `/${id}/notes/clear`, { eventId: event.id, reason: 'Medical details' }, 200, 'gm');
    await send('post', `/${id}/costs/${other}/clear-name`, { reason: 'Names a relative' }, 200, 'gm'); await refused(id, 'post', `/costs/${other}/clear-name`, { reason: 'Again' }, 'gm');
    const after = await stored(), all = JSON.stringify([after, await db.query('SELECT * FROM load_recovery_costs'), await db.query('SELECT * FROM load_recovery_told'), await db.query('SELECT * FROM load_recovery_events')]); for (const gone of ['axle', 'hospital', 'Taxi']) expect(all).not.toContain(gone);
    for (const [index, one] of after.entries()) { expect(one.content.amounts).toEqual(before[index].content.amounts); const line = one.content.costs.find((cost: Row) => cost.kind === 'TOW'); expect(line).toMatchObject({ amountCents: 60000, who: 'COMPANY', reason: null, addedBy: users.riley.id, reasonCleared: { by: users.gm.id, why: 'Medical details' } }); expect(one.content.costs.find((cost: Row) => cost.id === other)).toMatchObject({ name: null, nameCleared: { by: users.gm.id, why: 'Names a relative' } }); }
    // Another recovery manager's own approval isn't Riley's: a reason only the GM's approval names, Riley may clear.
    const { id: theirs } = await delivered(); await approve(theirs, 200, {}, 'gm'); const reason = (await history(theirs)).find((event: Row) => event.body === TOW.reason); await send('post', `/${theirs}/notes/clear`, { eventId: reason.id, reason: 'Medical details' }, 200);
  });

  it('clears why extra pay and the broker’s money were moved inside approvals too', async () => {
    const choices = (driver: string) => [{ about: 'EXTRA', driverId: driver, who: 'COMPANY', reason: 'Says they were ill' }, { about: 'BROKER', who: 'COMPANY', reason: 'Ill as well' }];
    const { id, driver } = await delivered(); await save(id, ended(driver, { costs: [TOW], broker: AGREED, choices: choices(driver) })); await approve(id); const before = await stored(), events = (await history(id)).filter((event: Row) => /ill/i.test(String(event.body ?? ''))); expect(events).toHaveLength(2);
    for (const event of events) { await refused(id, 'post', '/notes/clear', { eventId: event.id, reason: 'Medical details' }); await send('post', `/${id}/notes/clear`, { eventId: event.id, reason: 'Medical details' }, 200, 'gm'); }
    const [after] = await stored(); expect(JSON.stringify(after)).not.toMatch(/\bill\b/i); expect(after.content.amounts).toEqual(before[0].content.amounts); for (const choice of after.content.choices) expect(choice).toMatchObject({ reason: null, reasonCleared: { by: users.gm.id, why: 'Medical details' } });
  });

  it('clears who agreed at the broker on the load and in every approval, never an amount, and never by who approved', async () => {
    const { id, driver } = await delivered(); await approve(id); await reopen(id); await save(id, ended(driver, { costs: [PARKING, HOTEL], broker: { ...AGREED, agreedBy: 'Pat Lowe' } })); await approve(id); const before = await stored();
    expect([(await get(`/${id}`)).clearAgreedBy, (await get(`/${id}`, 'gm')).clearAgreedBy]).toEqual([false, true]);
    expect((await refused(id, 'post', '/broker/clear-name', { reason: 'Asked us to' }) as unknown as { body: Row }).body.message).toContain('ask another recovery manager');
    await send('post', `/${id}/broker/clear-name`, { reason: ' ' }, 400, 'gm'); await send('post', `/${id}/broker/clear-name`, { reason: 'Asked us to' }, 200, 'gm'); await refused(id, 'post', '/broker/clear-name', { reason: 'Again' }, 'gm');
    const after = await stored(), page = await get(`/${id}`, 'gm'); expect(JSON.stringify([after, await db.query('SELECT * FROM load_recoveries'), await db.query('SELECT * FROM load_recovery_events')])).not.toMatch(/Lee Park|Pat Lowe/);
    for (const [index, one] of after.entries()) { const { broker, ...rest } = one.content, { broker: was, ...same } = before[index].content; expect(rest).toEqual(same); expect(broker).toEqual({ ...was, agreedBy: null, agreedByCleared: { by: users.gm.id, at: expect.any(String), why: 'Asked us to' } }); }
    expect([page.clearAgreedBy, page.money.broker.agreedBy, page.money.broker.agreedCents, page.events[0]]).toEqual([false, null, 50000, expect.objectContaining({ kind: 'NOTE_CLEARED', body: 'Asked us to', metadata: { what: 'BROKER_NAME' } })]);
    // Another recovery manager's own approval isn't Riley's.
    const { id: theirs } = await delivered(); await approve(theirs, 200, {}, 'gm'); await send('post', `/${theirs}/broker/clear-name`, { reason: 'Asked us to' }, 200);
    // A name only an earlier approval still holds: the load has nothing to bring back, so its version stays.
    const { id: earlier, driver: jo } = await delivered(); await approve(earlier); await reopen(earlier); await save(earlier, ended(jo, { costs: [PARKING], broker: NOT_ASKED })); const at = await version(earlier); expect((await get(`/${earlier}`, 'gm')).clearAgreedBy).toBe(true);
    await send('post', `/${earlier}/broker/clear-name`, { reason: 'Asked us to' }, 200, 'gm'); expect(await version(earlier)).toBe(at); expect(JSON.stringify(await stored())).not.toContain('Lee Park'); await refused(earlier, 'post', '/broker/clear-name', { reason: 'Again' }, 'gm');
    // Not needed keeps the name until it is cleared.
    const { id: unused } = await start(); await send('patch', `/${unused}/broker`, { ...AGREED, version: 1 }, 200); await send('post', `/${unused}/not-needed`, { reason: 'Fixed', version: 2 }, 200); expect((await get(`/${unused}`)).clearAgreedBy).toBe(true);
    await send('post', `/${unused}/broker/clear-name`, { reason: 'Asked us to' }, 200); expect((await money(unused)).broker.agreedBy).toBeNull();
  });

  it('doesn’t ask again for who agreed once it was cleared, and an Edit amounts opened before can’t bring it back', async () => {
    const { id, driver } = await delivered(), opened = await version(id); await send('post', `/${id}/broker/clear-name`, { reason: 'Asked us to' }, 200); expect(await version(id)).toBe(opened + 1);
    await refused(id, 'patch', '/amounts', { ...ended(driver, { costs: [PARKING], broker: AGREED }), version: opened });
    await save(id, ended(driver, { costs: [PARKING], broker: { ...AGREED, agreedBy: null, agreed: '400' } })); expect((await money(id)).broker).toMatchObject({ answer: 'AGREED', agreedCents: 40000, agreedBy: null }); await approve(id); expect((await get(`/${id}`, 'gm')).clearAgreedBy).toBe(false);
    // Without an answer that was cleared, the name is still needed.
    const { id: other, driver: jo } = await delivered({ broker: NOT_ASKED }); await refused400(other, 'patch', '/amounts', { ...ended(jo, { costs: [PARKING], broker: { ...AGREED, agreedBy: null } }), version: await version(other) }, 'Type who agreed');
  });

  it('clears an Other cost’s name on a draft, after the cost was removed, and only on its own recovery', async () => {
    const TAXI = { kind: 'OTHER', name: 'Taxi for Sam’s wife', amount: '40', who: 'FIRST' }, { id, driver } = await delivered({ costs: [TAXI] }), opened = await version(id), [cost] = (await money(id)).costs;
    // On a draft the version moves, so an Edit amounts opened before can't save the name again.
    await send('post', `/${id}/costs/${cost.id}/clear-name`, { reason: 'Names a relative' }, 200); expect(await version(id)).toBe(opened + 1); await refused(id, 'patch', '/amounts', { ...ended(driver, { costs: [{ ...TAXI, id: cost.id }], broker: AGREED }), version: opened }); expect((await money(id)).costs[0].name).toBeNull();
    const { id: other, driver: jo } = await delivered({ costs: [TAXI] }), [theirs] = (await money(other)).costs; await refused(id, 'post', `/costs/${theirs.id}/clear-name`, { reason: 'Not here' }); expect((await money(other)).costs[0].name).toBe(TAXI.name);
    await approve(other); await reopen(other); await save(other, ended(jo, { costs: [], broker: AGREED })); expect((await get(`/${other}`, 'gm')).clearNames).toEqual([theirs.id]);
    await send('post', `/${other}/costs/${theirs.id}/clear-name`, { reason: 'Names a relative' }, 200, 'gm'); expect(JSON.stringify(await stored())).not.toContain('Taxi');
  });

  it('says an approved truck can’t be corrected any more, instead of asking to put the load back', async () => {
    const made = await start(); await send('patch', `/${made.id}/price-miles`, { ...trip(), version: 1 }, 200); await send('post', `/${made.id}/first-continues`, { ...going(), version: 2 }, 200);
    await send('post', `/${made.id}/delivered`, { deliveredAt: '2026-01-02T08:00', version: await version(made.id) }, 200); const saved = await get(`/${made.id}`);
    await refused400(made.id, 'patch', '', { ...form({ truckNumber: '999' }), version: saved.recovery.version }, 'put the load back');
    await approve(made.id); await reopen(made.id); await refused400(made.id, 'patch', '', { ...form({ truckNumber: '999' }), version: await version(made.id) }, 'approved once');
  });

  it('refuses to roll slice 3b back while anything of its own exists, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryApprovals1794050000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    const { id } = await start(); await undoTo(db, mine);
    const [{ id: row }] = await db.query(`SELECT id FROM load_recovery_drivers WHERE "recoveryId" = $1`, [id]);
    const [{ id: approval }] = await db.query(`INSERT INTO load_recovery_approvals ("recoveryId", number, content) VALUES ($1, 1, '{}') RETURNING id`, [id]); await refuses();
    await db.query(`INSERT INTO load_recovery_told ("approvalId", "driverId", "toldAt", how) VALUES ($1, $2, now(), 'PHONE')`, [approval, row]); await refuses(); await db.query('DELETE FROM load_recovery_told'); await db.query('DELETE FROM load_recovery_approvals');
    await db.query(`UPDATE load_recoveries SET status = 'FINISHED' WHERE id = $1`, [id]); await refuses(); await db.query(`UPDATE load_recoveries SET status = 'FINDING' WHERE id = $1`, [id]);
    for (const [kind, metadata] of [['APPROVED', {}], ['REOPENED', {}], ['DRIVER_TOLD', {}], ['NOTE_CLEARED', { what: 'COST_NAME' }], ['NOTE_CLEARED', { what: 'BROKER_NAME' }]] as [string, Row][]) { await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind, metadata) VALUES ($1, $2, $3)`, [id, kind, metadata]); await refuses(); await db.query('DELETE FROM load_recovery_events WHERE kind = $1', [kind]); }
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);

  it('refuses to roll slice 3a back while anything of its own exists, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryAmounts1794040000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    const { id } = await start(); await undoTo(db, mine);
    const [{ id: row }] = await db.query(`SELECT id FROM load_recovery_drivers WHERE "recoveryId" = $1`, [id]);
    await db.query(`INSERT INTO load_recovery_costs ("recoveryId", kind, "amountCents", who) VALUES ($1, 'TOW', 1, 'FIRST')`, [id]); await refuses(); await db.query('DELETE FROM load_recovery_costs');
    await db.query(`INSERT INTO load_recovery_choices ("recoveryId", about, who) VALUES ($1, 'BROKER', 'COMPANY')`, [id]); await refuses(); await db.query('DELETE FROM load_recovery_choices');
    await db.query(`UPDATE load_recovery_drivers SET "keepsPercent" = 35 WHERE id = $1`, [row]); await refuses(); await db.query('UPDATE load_recovery_drivers SET "keepsPercent" = NULL');
    for (const [column, value] of [['brokerAnswer', 'ASKED'], ['brokerAskedCents', 1], ['brokerAskedAt', '2026-01-02 08:00Z'], ['brokerAgreedBy', 'Lee Park'], ['brokerAnsweredAt', '2026-01-02 08:00Z']] as [string, unknown][]) {
      await db.query(`UPDATE load_recoveries SET "${column}" = $2 WHERE id = $1`, [id, value]); await refuses(); await db.query(`UPDATE load_recoveries SET "${column}" = NULL WHERE id = $1`, [id]);
    }
    // An amount they agreed to and the answer go together, and neither is ever zero.
    for (const wrong of [`"brokerAgreedCents" = 1`, `"brokerAnswer" = 'AGREED'`, `"brokerAskedCents" = 0`]) await expect(db.query(`UPDATE load_recoveries SET ${wrong} WHERE id = $1`, [id])).rejects.toThrow('violates check constraint');
    await db.query(`UPDATE load_recoveries SET "brokerAnswer" = 'AGREED', "brokerAgreedCents" = 1 WHERE id = $1`, [id]); await refuses(); await db.query(`UPDATE load_recoveries SET "brokerAnswer" = NULL, "brokerAgreedCents" = NULL WHERE id = $1`, [id]);
    for (const kind of ['AMOUNTS_CHANGED', 'BROKER_ASKED', 'BROKER_ANSWERED']) { await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind) VALUES ($1, $2)`, [id, kind]); await refuses(); await db.query('DELETE FROM load_recovery_events WHERE kind = $1', [kind]); }
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);

  it('refuses to roll slice 2b back while anything of its own exists, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryStops1794030000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    const { id } = await start(); await undoTo(db, mine);
    const [{ id: row }] = await db.query(`SELECT id FROM load_recovery_drivers WHERE "recoveryId" = $1`, [id]);
    await db.query(`UPDATE load_recoveries SET "stoppedDriverId" = $2 WHERE id = $1`, [id, row]); await refuses(); await db.query(`UPDATE load_recoveries SET "stoppedDriverId" = NULL WHERE id = $1`, [id]);
    for (const [column, value] of [['outcome', 'STOPPED'], ['stoppedAt', 'Lincoln, NE'], ['stopProblem', 'TRUCK'], ['stopReason', 'HOURS'], ['expectedAt', '2026-01-02 08:00']]) {
      await db.query(`UPDATE load_recovery_drivers SET "${column}" = $2 WHERE id = $1`, [row, value]); await refuses(); await db.query(`UPDATE load_recovery_drivers SET "${column}" = NULL WHERE id = $1`, [row]);
    }
    await db.query(`UPDATE load_recovery_drivers SET kind = 'CARRIER' WHERE id = $1`, [row]); await refuses(); await db.query(`UPDATE load_recovery_drivers SET kind = 'FIRST' WHERE id = $1`, [row]);
    for (const kind of ['DRIVER_STOPPED', 'DRIVER_DID_NOT_GO', 'FIRST_CONTINUES', 'FIRST_STOPPED_AGAIN', 'CARRIER_GIVEN', 'CARRIER_CHANGED', 'PUT_BACK']) {
      await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind) VALUES ($1, $2)`, [id, kind]); await refuses(); await db.query('DELETE FROM load_recovery_events WHERE kind = $1', [kind]);
    }
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);

  it('refuses to roll slice 2a back while anything of its own exists, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryDrivers1794020000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    const { id } = await start(); await undoTo(db, mine);
    const [{ id: row }] = await db.query(`SELECT id FROM load_recovery_drivers WHERE "recoveryId" = $1`, [id]);
    for (const [column, value] of [['priceCents', 1], ['wholeMiles', 1], ['deliveredAt', '2026-01-02 08:00']] as [string, unknown][]) {
      await db.query(`UPDATE load_recoveries SET "${column}" = $2 WHERE id = $1`, [id, value]); await refuses(); await db.query(`UPDATE load_recoveries SET "${column}" = NULL WHERE id = $1`, [id]);
    }
    for (const status of ['ON_THE_WAY', 'AMOUNTS']) { await db.query(`UPDATE load_recoveries SET status = $2 WHERE id = $1`, [id, status]); await refuses(); }
    await db.query(`UPDATE load_recoveries SET status = 'FINDING' WHERE id = $1`, [id]);
    for (const [column, value] of [['mcId', northwind], ['miles', 0], ['place', 'Omaha, NE'], ['emptyMiles', 0], ['answer', 'NO'], ['wantsCents', 0], ['agreedCents', 0], ['emptyRateCents', 0], ['expectedAt', '2026-01-02 08:00'], ['safetyUserId', users.safety.id], ['safetyAskedBy', users.riley.id],
      ['payCents', 0], ['removedAt', '2026-01-02 08:00Z'], ['removedBy', users.riley.id]] as [string, unknown][]) {
      await db.query(`UPDATE load_recovery_drivers SET "${column}" = $2 WHERE id = $1`, [row, value]); await refuses(); await db.query(`UPDATE load_recovery_drivers SET "${column}" = NULL WHERE id = $1`, [row]);
    }
    for (const kind of ['ASKED', 'RECOVERY']) { await db.query(`UPDATE load_recovery_drivers SET kind = $2 WHERE id = $1`, [row, kind]); await refuses(); }
    await db.query(`UPDATE load_recovery_drivers SET kind = 'FIRST' WHERE id = $1`, [row]);
    for (const kind of ['PRICE_MILES_CHANGED', 'DRIVER_ASKED', 'ANSWER_CHANGED', 'ASKED_REMOVED', 'LOAD_GIVEN', 'DRIVER_CHANGED', 'DELIVERED', 'NOT_DELIVERED']) {
      await db.query(`INSERT INTO load_recovery_events ("recoveryId", kind) VALUES ($1, $2)`, [id, kind]); await refuses(); await db.query('DELETE FROM load_recovery_events WHERE kind = $1', [kind]);
    }
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);

  it('refuses to roll back while a recovery or a recovery manager exists, turned off too, then rolls back and forward again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf(MIGRATION) - 1];
    // Its messages stop the group's own migration (load-recovery-group.integration.spec.ts); this one is about its records.
    await db.query('DELETE FROM notification_deliveries');
    await undoTo(db, MIGRATION);
    await db.query(`UPDATE users SET role = 'IT_SPECIALIST' WHERE id = $1`, [users.riley.id]);
    await db.query(`INSERT INTO load_recoveries (status, problem, "stoppedAt", "mcId") VALUES ('NEW', 'TRUCK', 'Lincoln, NE', $1)`, [northwind]);
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`DELETE FROM load_recoveries`);
    await db.query(`UPDATE users SET role = 'RECOVERY_MANAGER', status = 'INACTIVE' WHERE id = $1`, [users.riley.id]);
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`UPDATE users SET role = 'IT_SPECIALIST', status = 'ACTIVE' WHERE id = $1`, [users.riley.id]);
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
