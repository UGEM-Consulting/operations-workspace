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
import { deleteMember, KNOWN_REFERENCES } from '../src/modules/retention/delete';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { expectRefusalSpendsNothing, expectStaleVersion } from './contracts';
import { completeMfa, enrolForTest, ownCode } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Agent = ReturnType<typeof request.agent>;
type Key = 'riley' | 'gm' | 'admin' | 'emergency' | 'manager' | 'safety' | 'lead' | 'it' | 'viewer' | 'claims';
type Row = Record<string, unknown>;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const MIGRATION = 'LoadRecovery1794000000000';

// Section 98 slice 1a (approved Dec 28, 2026). Fictional people, companies and numbers only.
integration('Load recovery (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  let env: ReturnType<typeof validateEnvironment>, headers: Record<string, string>, northwind: string, lakeside: string, dispatcher: string, adminSecret: string;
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
  const version = async (id: string) => (await get(`/${id}`)).recovery.version as number;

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
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id); if (key === 'admin') adminSecret = secret;
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    [{ id: northwind }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
    [{ id: lakeside }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Lakeside Carriers', 'lakeside carriers') RETURNING id`);
  }, 30000);
  beforeEach(async () => {
    // Deleted, not truncated: a truncate rewrites every table it reaches, about a second for each of these short tests.
    for (const table of ['load_recovery_events', 'load_recovery_drivers', 'load_recoveries', 'dispatch_members']) await db.query(`DELETE FROM ${table}`);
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
    ['one name', { driverName: 'Sam' }, 'first and last name'], ['a phone in the name', { driverName: 'Sam 202-555-0119' }, 'first and last name'],
    ['no load number', { loadNumber: undefined }, 'Type the load number.'], ['an empty load number', { loadNumber: ' ' }, 'Type the load number.'],
    ['a truck number too long', { truckNumber: '12345678901' }, 'Type the truck number'], ['a truck with spaces', { truckNumber: '112 red' }, 'Type the truck number'], ['a trailer in the wrong form', { trailerNumber: 'T/14' }, 'A trailer number'],
    ['a phone of 5 digits', { phone: '55501' }, '7 to 15 digits'], ['no truck type', { truckType: undefined }, 'Choose the truck type.'], ['no MC', { mcId: '' }, 'Choose the MC.'],
    ['a driver who can’t continue with no reason', { problem: 'DRIVER' }, 'Choose why the driver can’t continue.'], ['a day that doesn’t exist', { deliveryDue: '2026-02-30T08:00' }, 'Enter the day and time'],
    ['a claim number in the wrong form', { problem: 'ACCIDENT', claimNumber: '13' }, 'looks like C-0013'], ['an SSN in the note', { note: 'SSN 123-45-6789' }, 'Remove the Social Security number'],
    ['a price, which comes with slice 2', { price: 5000 }, 'should not exist'],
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
  });

  it('refuses an SSN in every typed text, and answers 404 for a recovery that isn’t there', async () => {
    const { id } = await start(); await send('post', `/${id}/notes`, { note: 'Fictional' }, 200);
    const before = await get(`/${id}`), ssn = 'Fictional 123-45-6789';
    for (const [path, body] of [['notes', { note: ssn, shared: true }], ['not-needed', { version: 1, reason: ssn }], ['notes/clear', { eventId: before.events[0].id, reason: ssn }]] as [string, Row][]) await send('post', `/${id}/${path}`, body, 400);
    for (const field of ['exactPlace', 'broker', 'loadNumber', 'note']) await send('patch', `/${id}`, { ...form({ [field]: ssn }), version: 1 }, 400);
    expect(await get(`/${id}`)).toEqual(before);
    const missing = randomUUID();
    await agents.riley.get(`/api/load-recoveries/${missing}`).set(headers).expect(404);
    await send('patch', `/${missing}`, { ...form(), version: 1 }, 404);
    for (const [path, body] of [['start', { version: 1 }], ['manager', { version: 1 }], ['not-needed', { version: 1, reason: 'Fixed' }], ['notes', { note: 'Fictional' }], ['notes/clear', { reason: 'Wrong' }]] as [string, Row][]) await send('post', `/${missing}/${path}`, body, 404);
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
      for (const path of ['', '/options', `/${id}`]) await agents[key].get(`/api/load-recoveries${path}`).set(headers).expect(403);
      for (const [path, body] of [['', { ...form(), ...places }], ['/check', {}], [`/${id}/start`, { version: 1 }], [`/${id}/manager`, { version: 1 }], [`/${id}/not-needed`, { version: 1, reason: 'No' }], [`/${id}/notes`, { note: 'No' }],
        [`/${id}/notes/clear`, { reason: 'No' }]] as [string, Row][]) await send('post', path, body, 403, key);
      await send('patch', `/${id}`, { ...form(), version: 1 }, 403, key);
      await agents[key].get('/api/access/loadrecovery').set(headers).expect(403);
    }
    expect((await db.query(`SELECT count(*)::int AS events FROM load_recovery_events`))[0].events).toBe(events);
  });

  it('gives a recovery manager Load recovery only, with two-step verification required, and nobody else a menu item yet', async () => {
    const me = async (key: Key) => (await agents[key].get('/api/auth/me').set(headers).expect(200)).body;
    const riley = await me('riley');
    expect(riley.navigation.map((item: Row) => item.key)).toEqual(['loadrecovery', 'security']); expect(riley.landingPage).toBe('/load-recovery');
    for (const key of ['gm', 'admin', 'emergency', 'manager'] as Key[]) expect((await me(key)).navigation.map((item: Row) => item.key)).not.toContain('loadrecovery');
    await db.query(`DELETE FROM staff_mfa WHERE "userId" = $1`, [users.riley.id]);
    const again = request.agent(app.getHttpServer());
    expect((await again.post('/api/auth/login').set(headers).send({ email: users.riley.email, password }).expect(200)).body.mfa).toBe('enrol');
    await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.riley.id);
  });

  it('refuses giving anyone the role until Load recovery opens to staff', async () => {
    const person = { firstName: 'Noa', lastName: 'Example', email: 'lr.noa@example.test' };
    const made = await agents.admin.post('/api/users').set(headers).send({ ...person, role: Role.RECOVERY_MANAGER }).expect(400);
    expect(made.body.message).toContain('Recovery managers can’t be added yet');
    const changed = await agents.admin.patch(`/api/users/${users.it.id}`).set(headers).send({ role: Role.RECOVERY_MANAGER, code: await ownCode(db, users.admin.id, adminSecret) }).expect(400);
    expect(changed.body.message).toContain('Recovery managers can’t be added yet');
    expect((await db.query(`SELECT role FROM users WHERE id = $1`, [users.it.id]))[0].role).toBe(Role.IT_SPECIALIST);
    expect((await db.query(`SELECT count(*)::int AS n FROM users WHERE email = $1`, [person.email]))[0].n).toBe(0);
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
    expect((await check({ driverName: 'sam  RIVERA' })).busy).toEqual([expect.objectContaining({ ...first, name: 'Sam Rivera', sameName: true, samePhone: false, sameTruck: false })]);
    expect((await check({ phone: '+1 202 555 0119' })).busy).toEqual([expect.objectContaining({ samePhone: true, sameName: false })]);
    expect((await check({ truckNumber: '#112' })).busy).toEqual([expect.objectContaining({ sameTruck: true })]);
    // Half-typed values match nothing.
    expect(await check({ driverName: 'Sam', phone: '555', truckNumber: '11' })).toEqual({ reported: [], busy: [] });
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
    for (const [kind, name] of [['ASKED', 'Azamat St.Toktobek'], ['RECOVERY', 'бакыт сыдыков'], ['CARRIER', 'Granite Haulworks']]) await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name) VALUES ($1, $2, $3)`, [id, kind, name]);
    const { people } = await knownNames(db);
    expect(people).toEqual(expect.arrayContaining(['Nurbek', 'Ashyrkulov', 'Azamat', 'Toktobek', 'Бакыт', 'Сыдыков']));
    expect(people).not.toEqual(expect.arrayContaining(['Haulworks'])); expect(people).not.toEqual(expect.arrayContaining(['Granite']));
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

  it('refuses to roll back while a recovery or a recovery manager exists, turned off too, then rolls back and forward again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf(MIGRATION) - 1];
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
