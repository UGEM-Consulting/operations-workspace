import { randomBytes } from 'node:crypto';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configureApp } from '../src/common/configure-app';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { AuthModule } from '../src/modules/auth/auth.module';
import { attemptKey } from '../src/modules/auth/attempts';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { removeUnsavedEstimates } from '../src/modules/load-recovery/estimates';
import { MapClient } from '../src/modules/load-recovery/map.client';
import { LoadRecoveryModule } from '../src/modules/load-recovery/load-recovery.module';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { type FakeMap, fakeMap } from './fake-map';
import { completeMfa, enrolForTest } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';
type Row = Record<string, unknown>;
type Key = 'riley' | 'gm' | 'emergency' | 'manager';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;

// Section 98 slice 5a. The stand-in's map: Denver to Lincoln 505 miles, Lincoln to Des Moines 195, Des Moines to Chicago 310, Omaha to Lincoln 55. Fictional people, companies and numbers only.
integration('Estimate miles (disposable PostgreSQL)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, map: FakeMap, headers: Record<string, string>, mcId: string;
  const password = randomBytes(24).toString('base64url'), agents = {} as Record<Key, ReturnType<typeof request.agent>>, users = {} as Record<Key | 'safety', User>, KEY = 'fictional-map-key-0123456789';
  const PEOPLE: Record<Key | 'safety', [Role, string]> = { riley: [Role.RECOVERY_MANAGER, 'Riley Stone'], gm: [Role.GENERAL_MANAGER, 'Gale Marsh'], emergency: [Role.SYSTEM_ADMIN, 'Emery Spare'], manager: [Role.DISPATCHER_MANAGER, 'Avery Quinn'], safety: [Role.SAFETY_MANAGER, 'Morgan Hale'] };
  const send = async (method: 'post' | 'patch', path: string, body: Row, status = 200, key: Key = 'riley') => { const answer = await agents[key][method](`/api/load-recoveries${path}`).set(headers).send(body); expect({ status: answer.status, message: answer.status === status ? undefined : answer.body.message }).toEqual({ status, message: undefined }); return answer.body; };
  const get = async (id: string, key: Key = 'riley') => (await agents[key].get(`/api/load-recoveries/${id}`).set(headers).expect(200)).body;
  const version = async (id: string) => (await get(id)).recovery.version as number;
  const refused = async (method: 'post' | 'patch', path: string, body: Row, status: number, words: string, key: Key = 'riley') => { const answer = await agents[key][method](`/api/load-recoveries${path}`).set(headers).send(body); expect({ status: answer.status, message: String(answer.body.message) }).toEqual({ status, message: words }); };
  const places = { stoppedAt: 'Lincoln, NE', origin: 'Denver, CO', deliversTo: 'Chicago, IL' }, about = { about: 'PRICE_MILES', ...places };
  const start = async (over: Row = {}) => (await send('post', '', { driverName: 'Sam Rivera', truckNumber: '112', truckType: 'SEMI', mcId, problem: 'TRUCK', loadNumber: '448812', exactPlace: 'Truck stop, I-80 exit 401', broker: 'Fictional Brokerage', ...places, ...over }, 201)).id as string;
  const estimate = async (id: string, body: Row = about, key: Key = 'riley') => send('post', `/${id}/estimates`, body, 200, key);
  const priceMiles = async (id: string, over: Row = {}, status = 200) => send('patch', `/${id}/price-miles`, { version: await version(id), price: '5000', wholeMiles: '1000', milesDriven: '500', ...places, ...over }, status);
  const continues = async (id: string, over: Row = {}) => send('post', `/${id}/first-continues`, { version: await version(id), expectedAt: '2026-12-29T07:00', truckNumber: '112', truckType: 'SEMI', safetyUserId: users.safety.id, safetyOk: true, hoursOk: true, ...over });
  const uses = async (who: string) => (await db.query('SELECT attempts FROM login_attempts WHERE key = $1', [attemptKey('load-recovery-estimates', who)]))[0]?.attempts ?? 0;
  const calculate = async (id: string, body: Row) => (await send('post', `/${id}/calculate`, body)).split;
  const rows = () => db.query(`SELECT "fromPlace", "stopPlace", "toPlace", "drivenMiles", "leftMiles" FROM load_recovery_estimates ORDER BY "createdAt"`);
  const jo = (over: Row = {}) => ({ driverName: 'Jo Kim', truckNumber: '207', truckType: 'SEMI', mcId, phone: '(202) 555-0127', place: 'Omaha, NE', answer: 'YES', pay: '3000', ...over });
  /** A recovery with 500 of 1,000 miles left, which Jo has for $3,000. */
  async function given(over: Row = {}) {
    const id = await start(); await priceMiles(id, over); return { id, driverId: await gives(id) };
  }
  async function gives(id: string) {
    const { driverId } = await send('post', `/${id}/drivers`, { ...jo(), version: await version(id) });
    await send('post', `/${id}/drivers/${driverId}/give`, { version: await version(id), take: 'OWN', pay: '3000', expectedAt: '2026-12-29T07:00', safetyUserId: users.safety.id, safetyOk: true, hoursOk: true, brokerOk: true });
    return driverId as string;
  }
  const stopped = async (id: string, driverId: string, over: Row = {}) => send('post', `/${id}/drivers/${driverId}/stopped`, { version: await version(id), problem: 'TRUCK', stoppedAt: 'Des Moines, IA', miles: '193', pay: '1158', ...over });

  beforeAll(async () => {
    map = await fakeMap();
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test', CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64'), OPENROUTESERVICE_API_KEY: KEY, OPENROUTESERVICE_API_BASE: map.url });
    headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule, LoadRecoveryModule] }).compile();
    app = module.createNestApplication(); closeSessions = installSessions(app, env); configureApp(app, env.CORS_ORIGINS); await app.init();
    await clearTables(db, 'TRUNCATE users, staff_sessions, login_attempts, staff_mfa, mcs, dispatch_members, load_recoveries CASCADE');
    const passwordHash = await hashPassword(password);
    for (const [key, [role, name]] of Object.entries(PEOPLE) as [Key, [Role, string]][]) {
      const [firstName, lastName] = name.split(' ');
      users[key] = await db.getRepository(User).save({ firstName, lastName, email: `est.${key}@example.test`, role, status: UserStatus.ACTIVE, emergency: key === 'emergency', passwordHash });
      if (PEOPLE[key][0] === Role.SAFETY_MANAGER) continue;
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = request.agent(app.getHttpServer());
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
    [{ id: mcId }] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Northwind Freight', 'northwind freight') RETURNING id`);
  }, 30000);
  beforeEach(async () => {
    map.asked.length = 0; map.fail = null;
    await db.query(`UPDATE load_recoveries SET "stoppedDriverId" = NULL`); for (const table of ['load_recovery_approvals', 'load_recovery_events', 'load_recovery_choices', 'load_recovery_costs', 'load_recovery_drivers', 'load_recoveries', 'login_attempts']) await db.query(`DELETE FROM ${table}`);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (closeSessions) await closeSessions(); if (app) await app.close(); if (map) await map.close();
    if (db?.isInitialized) { await clearTables(db, 'TRUNCATE load_recoveries, mcs, users CASCADE'); await db.destroy(); }
  });

  it('estimates, splits the whole trip and saves the miles as the map’s, with who and when', async () => {
    const id = await start(), made = await estimate(id);
    expect(made).toEqual({ id: expect.any(String), from: 'Denver, CO', stop: 'Lincoln, NE', to: 'Chicago, IL', found: ['Denver, Colorado', 'Lincoln, Nebraska', 'Chicago, Illinois'], drivenMiles: 505, leftMiles: 505, line: { driven: [[0, 40], [25.25, 41], [50.5, 40]], left: [[50.5, 40], [75.75, 41], [101, 40]] } });
    // Nothing about the load changed, and only the places left the workspace.
    expect((await get(id)).recovery).toMatchObject({ version: 1, milesDriven: null, milesFrom: null });
    const left = JSON.stringify(map.asked); for (const secret of ['Sam', '448812', 'Fictional', 'I-80', id]) expect(left).not.toContain(secret);
    expect(await calculate(id, { wholeMiles: '1000', estimateId: made.id })).toEqual({ miles: 500, driven: 500, left: 500, wholeMiles: 1000, total: 1000, mapMiles: 1010, whole: 1010, far: false });
    // Miles that aren't typed follow the split, so what is left and its pay do too.
    expect((await send('post', `/${id}/calculate`, { price: '5000', wholeMiles: '1100', estimateId: made.id })).offer).toMatchObject({ milesLeft: 550 });
    expect(await calculate(id, { estimateId: made.id })).toMatchObject({ miles: 505, total: null, whole: 1010 });
    expect(await calculate(id, { wholeMiles: '600', estimateId: made.id })).toMatchObject({ miles: 300, far: true });
    await priceMiles(id, { estimateId: made.id });
    const page = await get(id, 'gm');
    expect(page.recovery).toMatchObject({ milesDriven: 500, milesFrom: 'MAP', milesBy: 'Riley Stone', milesAt: expect.any(String) });
    expect(page.stretch).toMatchObject({ from: 'Denver, CO', stop: 'Lincoln, NE', to: 'Chicago, IL', startMiles: 0, beforeMiles: 0, estimate: { id: made.id, drivenMiles: 505 } });
    // Another person can change only the price without becoming who estimated it.
    await send('patch', `/${id}/price-miles`, { version: 2, price: '5200', wholeMiles: '1000', milesDriven: '500', ...places, estimateId: made.id }, 200, 'gm');
    expect((await get(id)).recovery).toMatchObject({ milesFrom: 'MAP', milesBy: 'Riley Stone' });
    // A new whole trip splits the saved miles again, whoever estimated them.
    expect(await calculate(id, { wholeMiles: '1100', estimateId: made.id })).toMatchObject({ miles: 550 });
    await priceMiles(id, { wholeMiles: '1100', milesDriven: '550', estimateId: made.id }); expect((await get(id)).recovery).toMatchObject({ milesFrom: 'MAP', milesDriven: 550 });
  });

  it('says when miles were changed by hand or typed, never on the page’s word', async () => {
    const id = await start(), made = await estimate(id);
    await priceMiles(id, { milesDriven: '480', estimateId: made.id }); expect((await get(id)).recovery.milesFrom).toBe('HAND');
    await priceMiles(id, { milesDriven: '480', estimateId: null }); expect((await get(id)).recovery.milesFrom).toBe('HAND');
    // Another number, or another place under the same number, is still that estimate changed by hand; miles typed anew are typed.
    await priceMiles(id, { milesDriven: '470' }); expect((await get(id)).recovery.milesFrom).toBe('HAND');
    await priceMiles(id, { milesDriven: '500', estimateId: made.id }); expect((await get(id)).recovery.milesFrom).toBe('MAP'); await priceMiles(id, { stoppedAt: 'Omaha, NE' }); expect((await get(id)).recovery.milesFrom).toBe('HAND');
    await priceMiles(id, { milesDriven: null }); await priceMiles(id); expect((await get(id)).recovery.milesFrom).toBe('TYPED');
    await priceMiles(id, { milesDriven: null }); expect((await get(id)).recovery).toMatchObject({ milesFrom: null, milesBy: null, milesAt: null });
    await refused('patch', `/${id}/price-miles`, { version: await version(id), ...places, milesFrom: 'MAP' }, 400, 'property milesFrom should not exist');
  });

  it('refuses an estimate of other places, of someone else, of another recovery, or an old one', async () => {
    const id = await start(), made = await estimate(id), OLD = 'This estimate is too old. Estimate again, or type the miles.', body = async (over: Row = {}) => ({ version: await version(id), price: '5000', wholeMiles: '1000', milesDriven: '500', ...places, estimateId: made.id, ...over });
    await refused('patch', `/${id}/price-miles`, await body({ stoppedAt: 'Omaha, NE' }), 400, 'The places changed. Estimate again, or type the miles.');
    await refused('patch', `/${id}/price-miles`, await body(), 400, OLD, 'gm');
    const other = await start({ loadNumber: '2' }); await refused('patch', `/${other}/price-miles`, await body({ version: 1 }), 400, OLD); expect(await calculate(other, { estimateId: made.id })).toBeNull();
    await db.query(`UPDATE load_recovery_estimates SET "createdAt" = now() - interval '13 hours'`); await refused('patch', `/${id}/price-miles`, await body(), 400, OLD);
    expect((await get(id)).recovery).toMatchObject({ version: 1, milesDriven: null });
  });

  it('says what a person can do when a place isn’t found, there is no route, or the service is down, and keeps nothing', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const id = await start();
    await refused('post', `/${id}/estimates`, { ...about, stoppedAt: 'Lincon, NE' }, 400, 'We couldn’t find Lincon, NE. Check the spelling, or type the miles.');
    await refused('post', `/${id}/estimates`, { ...about, deliversTo: 'Honolulu, HI' }, 400, 'The map found no truck route between these places. Check them, or type the miles.');
    await refused('post', `/${id}/estimates`, { about: 'PRICE_MILES', origin: 'Lincoln, NE', stoppedAt: 'Lincoln, NE', deliversTo: 'Lincoln, NE' }, 400, 'These places are the same on the map, so there are no miles to estimate. Check them, or type the miles.');
    await refused('post', `/${id}/estimates`, { about: 'EMPTY', place: 'Lincoln, NE' }, 400, 'Both places are the same on the map, so there are no miles to estimate. Check them, or type the miles.');
    map.fail = { status: 503 }; await refused('post', `/${id}/estimates`, about, 503, 'Miles can’t be estimated right now. Type them. Save as usual.');
    expect(await rows()).toEqual([]); map.asked.length = 0;
    // None of these reaches the service.
    await refused('post', `/${id}/estimates`, { ...about, origin: null }, 400, 'Type the origin, where it stopped and where it delivers to first.');
    await refused('post', `/${id}/estimates`, { ...about, origin: '12 Main Street, Denver' }, 400, 'Type a city and state, or a ZIP. Like Lincoln, NE. Leave out streets and names of places.');
    await refused('post', `/${id}/estimates`, { about: 'EMPTY' }, 400, 'Type where the driver is now first.');
    await send('post', `/${id}/estimates`, { about: 'STOP', stoppedAt: 'Omaha, NE' }, 409);
    await send('post', `/${id}/estimates`, about, 403, 'manager'); await send('post', `/${id}/estimates`, about, 403, 'emergency');
    expect(map.asked).toEqual([]);
  });

  it('answers without a key as when the service is down, keeps nothing and counts nothing', async () => {
    const id = await start(); jest.spyOn(MapClient.prototype, 'ready', 'get').mockReturnValue(false);
    await refused('post', `/${id}/estimates`, about, 503, 'Miles can’t be estimated right now. Type them. Save as usual.');
    expect(await rows()).toEqual([]); expect(map.asked).toEqual([]); expect(await db.query('SELECT 1 FROM login_attempts')).toEqual([]);
  });

  it('names the place that is missing, and where to add it', async () => {
    const { id, driverId } = await given({ deliversTo: null }); map.asked.length = 0;
    await refused('post', `/${id}/estimates`, { about: 'STOP', stoppedAt: 'Des Moines, IA' }, 400, 'Add where the load delivers to in Price and miles on the load recovery’s page first, or type the miles.');
    await stopped(id, driverId); await refused('post', `/${id}/estimates`, { about: 'AMOUNTS' }, 400, 'Add where the load delivers to under What to offer on the load recovery’s page first, or type the miles.');
    await db.query(`UPDATE load_recoveries SET status = 'AMOUNTS' WHERE id = $1`, [id]);
    await refused('post', `/${id}/estimates`, { about: 'AMOUNTS' }, 400, 'A place is missing, so miles can’t be estimated. Type the miles.'); expect(map.asked).toEqual([]);
  });

  it('counts 30 an hour for each person and 300 a day for everyone, only when the service is asked', async () => {
    const id = await start(), limit = async (who: string, attempts: number) => db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, $2, now() + interval '1 hour') ON CONFLICT (key) DO UPDATE SET attempts = $2`, [attemptKey('load-recovery-estimates', who), attempts]);
    await send('post', `/${id}/estimates`, { ...about, origin: null }, 400); expect(await db.query(`SELECT 1 FROM login_attempts`)).toEqual([]);
    await limit(users.riley.id, 29); await estimate(id); map.asked.length = 0;
    await refused('post', `/${id}/estimates`, about, 429, 'You have used this hour’s estimates. Type the miles, or wait.');
    await estimate(id, about, 'gm'); map.asked.length = 0;
    await limit(users.riley.id, 1); await limit('workspace', 300); await refused('post', `/${id}/estimates`, about, 429, 'The map’s limit for today is reached. Type the miles.');
    // A refusal spends nothing of either.
    expect([await uses(users.riley.id), await uses('workspace')]).toEqual([1, 300]); await limit(users.riley.id, 30); await limit('workspace', 5); await send('post', `/${id}/estimates`, about, 429); expect([await uses(users.riley.id), await uses('workspace')]).toEqual([30, 5]);
    expect(map.asked).toEqual([]);
  });

  it('splits only the miles that were left when a recovery driver stops too, and again on Edit amounts', async () => {
    const { id, driverId } = await given(), made = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' });
    expect(made).toMatchObject({ from: 'Lincoln, NE', stop: 'Des Moines, IA', to: 'Chicago, IL', drivenMiles: 195, leftMiles: 310 });
    expect(await calculate(id, { estimateId: made.id, about: 'STOP' })).toMatchObject({ miles: 193, driven: 193, left: 307, total: 500 });
    await refused('post', `/${id}/drivers/${driverId}/stopped`, { version: await version(id), problem: 'TRUCK', stoppedAt: 'Omaha, NE', miles: '193', pay: '1158', estimateId: made.id }, 400, 'The places changed. Estimate again, or type the miles.');
    await stopped(id, driverId, { estimateId: made.id });
    let page = await get(id);
    expect(page.recovery).toMatchObject({ milesDriven: 500, milesFrom: 'TYPED' }); expect(page.earlier[0]).toMatchObject({ miles: 193, milesFrom: 'MAP', milesBy: 'Riley Stone' });
    expect(page.stretch).toMatchObject({ driverId, from: 'Lincoln, NE', stop: 'Des Moines, IA', startMiles: 0, beforeMiles: 500, estimate: { id: made.id } });
    // In Price and miles nothing is estimated any more: it would change an earlier driver's miles.
    await send('post', `/${id}/estimates`, about, 409);
    const again = await estimate(id, { about: 'AMOUNTS' }); expect(again).toMatchObject({ from: 'Lincoln, NE', stop: 'Des Moines, IA' });
    const form = (over: Row = {}, miles = '193') => ({ price: '5000', wholeMiles: '1000', milesDriven: '500', drivers: [{ id: driverId, miles, pay: '1158' }], costs: [], choices: [], broker: { answer: 'NOT_ASKED' }, ...over });
    // Worked out from what is typed there: with 100 miles more in the whole trip, 600 were left.
    expect((await send('post', `/${id}/amounts/calculate`, { version: await version(id), ...form({ wholeMiles: '1100', estimateId: again.id }) })).split).toMatchObject({ miles: 232, total: 600 });
    await send('patch', `/${id}/amounts`, { version: await version(id), ...form({ wholeMiles: '1100', estimateId: again.id }, '232') });
    page = await get(id); expect(page.earlier[0]).toMatchObject({ miles: 232, milesFrom: 'MAP' }); expect(page.stretch.estimate.id).toBe(again.id); expect(page.recovery.milesFrom).toBe('TYPED');
    // Another whole trip without the map leaves a number that isn't its split; so does another number.
    await send('patch', `/${id}/amounts`, { version: await version(id), ...form({ wholeMiles: '1200' }, '232') }); expect((await get(id)).earlier[0]).toMatchObject({ miles: 232, milesFrom: 'HAND' });
    // Correcting the first stop moves where the next driver's stretch began.
    await priceMiles(id, { wholeMiles: '1200', stoppedAt: 'Omaha, NE', lastStoppedAt: 'Des Moines, IA' }); expect((await get(id)).stretch).toMatchObject({ from: 'Omaha, NE', stop: 'Des Moines, IA' });
  });

  it('takes “Estimated by map” off the last driver when a place under it is corrected', async () => {
    const { id, driverId } = await given(), made = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); await stopped(id, driverId, { estimateId: made.id });
    await priceMiles(id, { lastStoppedAt: 'Omaha, NE' }); expect((await get(id)).earlier[0].milesFrom).toBe('HAND');
  });

  it.each([['the origin', { origin: 'Omaha, NE' }], ['where the first driver stopped', { stoppedAt: 'Omaha, NE' }], ['the whole trip', { wholeMiles: '1200' }], ['the miles', { milesDriven: '480' }]])('takes it off the first driver too, after a later stop, when %s is corrected', async (_what, over) => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); const driverId = await gives(id); await stopped(id, driverId);
    const same = { lastStoppedAt: 'Des Moines, IA' }; await priceMiles(id, { ...same, price: '5100' }); expect((await get(id)).recovery.milesFrom).toBe('MAP');
    await priceMiles(id, { ...same, price: '5100', ...over }); expect((await get(id)).recovery).toMatchObject({ milesFrom: 'HAND', milesBy: 'Riley Stone' });
  });

  it('keeps Price and miles open to other changes after a place was corrected without a new estimate', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); expect((await get(id)).stretch.estimate.id).toBe(made.id);
    await priceMiles(id, { stoppedAt: 'Omaha, NE' }); const page = await get(id); expect(page.recovery.milesFrom).toBe('HAND'); expect(page.stretch).toMatchObject({ stop: 'Omaha, NE', estimate: null });
    // As the page does: it names whatever estimate it was given.
    await priceMiles(id, { stoppedAt: 'Omaha, NE', price: '5100', estimateId: page.stretch.estimate?.id ?? null });
  });

  it('takes it off everyone when the whole trip is corrected after the first driver drove the rest', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); const driverId = await gives(id);
    const next = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); await stopped(id, driverId, { estimateId: next.id }); expect((await get(id)).earlier[0].milesFrom).toBe('MAP');
    await continues(id, { brokerOk: true }); await send('post', `/${id}/delivered`, { version: await version(id), deliveredAt: '2026-12-28T07:20' });
    const form = async (over: Row) => send('patch', `/${id}/amounts`, { version: await version(id), price: '5000', wholeMiles: '1000', milesDriven: '807', drivers: [{ id: driverId, miles: '193', pay: '1158' }], costs: [], choices: [], broker: { answer: 'NOT_ASKED' }, ...over });
    await form({ price: '5100' }); expect((await get(id)).earlier[0].milesFrom).toBe('MAP');
    await form({ wholeMiles: '1200', milesDriven: '1007' }); expect((await get(id)).earlier[0]).toMatchObject({ miles: 193, milesFrom: 'HAND' });
    expect((await db.query(`SELECT "milesFrom" FROM load_recovery_drivers WHERE "recoveryId" = $1 AND kind = 'FIRST'`, [id]))[0].milesFrom).not.toBe('MAP');
  });

  it('splits the whole trip in Price and miles while the load is on the way, even from the place where it is now', async () => {
    const { id } = await given({ milesDriven: '100' }), made = await estimate(id, { about: 'PRICE_MILES', origin: 'Lincoln, NE', stoppedAt: 'Omaha, NE', deliversTo: 'Chicago, IL' });
    expect(made).toMatchObject({ drivenMiles: 55, leftMiles: 450 });
    expect(await calculate(id, { wholeMiles: '1000', estimateId: made.id })).toMatchObject({ miles: 109, total: 1000 });
    await priceMiles(id, { origin: 'Lincoln, NE', stoppedAt: 'Omaha, NE', milesDriven: '109', estimateId: made.id }); expect((await get(id)).recovery).toMatchObject({ milesDriven: 109, milesFrom: 'MAP' });
  });

  it('measures the first driver from the origin at a second stop when nobody typed their miles before', async () => {
    const id = await start(); await continues(id); const made = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' });
    expect(made).toMatchObject({ from: 'Denver, CO', stop: 'Des Moines, IA', drivenMiles: 700, leftMiles: 310 });
    expect(await calculate(id, { estimateId: made.id, about: 'STOP' })).toMatchObject({ miles: 700, total: null });
    await send('post', `/${id}/first-stopped`, { version: await version(id), problem: 'TRUCK', stoppedAt: 'Des Moines, IA', miles: '700', estimateId: made.id });
    const page = await get(id); expect(page.recovery).toMatchObject({ milesDriven: 700, milesFrom: 'MAP' }); expect(page.stretch).toMatchObject({ from: 'Denver, CO', stop: 'Des Moines, IA', startMiles: 0, beforeMiles: 0 });
    // The rate confirmation's miles split the whole of it.
    expect(await calculate(id, { wholeMiles: '1000', estimateId: made.id })).toMatchObject({ miles: 693, total: 1000 });
  });

  it('says again where the miles come from after Put back, when the whole trip was corrected meanwhile', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); await continues(id);
    await send('post', `/${id}/delivered`, { version: await version(id), deliveredAt: '2026-12-28T07:20' });
    // They drove all of it: no stretch to estimate, and no label of the map's on it.
    const over = await get(id); expect(over.stretch).toBeNull(); expect(over.recovery.milesFrom).toBeNull(); map.asked.length = 0; await send('post', `/${id}/estimates`, { about: 'AMOUNTS' }, 409); expect(map.asked).toEqual([]);
    const form = (wholeMiles: string) => ({ price: '5000', wholeMiles, milesDriven: '1000', drivers: [], costs: [], choices: [], broker: { answer: 'NOT_ASKED' } });
    await send('patch', `/${id}/amounts`, { version: await version(id), ...form('1100') });
    await send('post', `/${id}/put-back`, { version: await version(id), reason: 'Pressed by mistake.' }); expect((await get(id)).recovery).toMatchObject({ milesDriven: 500, milesFrom: 'HAND' });
  });

  it('keeps the map’s miles after the load is delivered, and says who typed them when it wasn’t', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id });
    const { driverId } = await send('post', `/${id}/drivers`, { ...jo(), version: await version(id) }); await send('post', `/${id}/drivers/${driverId}/give`, { version: await version(id), take: 'OWN', pay: '3000', expectedAt: '2026-12-29T07:00', safetyUserId: users.safety.id, safetyOk: true, hoursOk: true, brokerOk: true });
    await send('post', `/${id}/not-delivered`, { version: await version(id), reason: 'The load was lost.', miles: '200', pay: '1200' });
    expect((await get(id)).given).toMatchObject({ miles: 200, milesFrom: 'TYPED', milesBy: 'Riley Stone' });
    await send('post', `/${id}/put-back`, { version: await version(id), reason: 'Pressed by mistake.' }); expect((await get(id)).given).toMatchObject({ miles: null, milesFrom: null, milesAt: null });
    await send('post', `/${id}/delivered`, { version: await version(id), deliveredAt: '2026-12-28T07:20' });
    // The miles of whoever drove on aren't part of what the map split.
    const form = { price: '5100', wholeMiles: '1000', milesDriven: '500', drivers: [{ id: driverId, miles: '500', pay: '3000' }], costs: [], choices: [], broker: { answer: 'NOT_ASKED' } };
    await send('patch', `/${id}/amounts`, { version: await version(id), ...form }); expect((await get(id)).recovery.milesFrom).toBe('MAP');
    expect((await send('post', `/${id}/amounts/calculate`, { version: await version(id), ...form, estimateId: made.id })).split).toMatchObject({ miles: 500, total: 1000 });
  });

  it('counts the first driver’s own miles from before when they stop again', async () => {
    const id = await start(); await priceMiles(id); await continues(id);
    const made = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); expect(await calculate(id, { estimateId: made.id, about: 'STOP' })).toMatchObject({ miles: 693, driven: 193, left: 307, total: 500 });
    await send('post', `/${id}/first-stopped`, { version: await version(id), problem: 'TRUCK', stoppedAt: 'Des Moines, IA', miles: '693', estimateId: made.id });
    const page = await get(id); expect(page.recovery).toMatchObject({ milesDriven: 693, milesFrom: 'MAP' }); expect(page.stretch).toMatchObject({ from: 'Lincoln, NE', stop: 'Des Moines, IA', startMiles: 500, beforeMiles: 500 });
    // Price and miles measures the same last stretch, and a new whole trip splits it again.
    expect(await estimate(id, { ...about, stoppedAt: 'Des Moines, IA' })).toMatchObject({ from: 'Lincoln, NE' });
    expect(await calculate(id, { wholeMiles: '1100', estimateId: made.id })).toMatchObject({ miles: 732 });
    await priceMiles(id, { wholeMiles: '1100', milesDriven: '732', stoppedAt: 'Des Moines, IA', estimateId: made.id }); expect((await get(id)).recovery.milesFrom).toBe('MAP');
  });

  it('estimates a driver’s empty miles to where the load is, until the load is somewhere else', async () => {
    const id = await start(); await priceMiles(id);
    const made = await estimate(id, { about: 'EMPTY', place: 'Omaha, NE' }); expect(made).toMatchObject({ from: 'Omaha, NE', stop: null, to: 'Lincoln, NE', found: ['Omaha, Nebraska', 'Lincoln, Nebraska'], drivenMiles: 55 });
    const { driverId } = await send('post', `/${id}/drivers`, { ...jo({ emptyMiles: '55', estimateId: made.id }), version: await version(id) }), asked = async () => (await get(id)).asked[0];
    expect(await asked()).toMatchObject({ emptyMiles: 55, emptyEstimate: { id: made.id, found: ['Omaha, Nebraska', 'Lincoln, Nebraska'] } });
    const change = async (over: Row, status = 200) => send('patch', `/${id}/drivers/${driverId}`, { ...jo({ emptyMiles: '55', estimateId: made.id, ...over }), version: await version(id) }, status);
    await change({ emptyMiles: '60' }); expect((await asked()).emptyEstimate).toBeNull();
    await change({}); expect((await asked()).emptyEstimate).toMatchObject({ id: made.id }); await change({ place: 'Des Moines, IA' }, 400);
    // The empty miles never split the trip.
    expect(await calculate(id, { estimateId: made.id })).toBeNull();
    await priceMiles(id, { stoppedAt: 'Des Moines, IA' }); expect((await asked()).emptyEstimate).toBeNull();
  });

  it('gives the route to draw, with the miles as saved, from Finding a driver to On the way, and asks the map nothing for it', async () => {
    const id = await start(), made = await estimate(id); expect((await get(id)).route).toBeNull();
    await priceMiles(id, { estimateId: made.id }); map.asked.length = 0;
    const sam = { name: 'Sam Rivera', from: 'Denver, CO', stop: 'Lincoln, NE', miles: 500, milesFrom: 'MAP', line: made.line.driven };
    expect((await get(id, 'gm')).route).toMatchObject({ legs: [sam], left: { to: 'Chicago, IL', miles: 500, line: made.line.left } });
    // Another number keeps the route, and says so.
    await priceMiles(id, { milesDriven: '480', estimateId: made.id }); const route = (await get(id)).route; expect(route).toMatchObject({ legs: [{ miles: 480, milesFrom: 'HAND', line: made.line.driven }], left: { miles: 520 } });
    expect(map.asked).toEqual([]);
    // After a second stop each driver has a stretch, and only what is left now is drawn as left.
    const driverId = await gives(id); expect((await get(id)).route).toEqual(route);
    const next = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); await stopped(id, driverId, { estimateId: next.id, miles: '201' });
    expect((await get(id)).route).toMatchObject({ legs: [{ ...sam, miles: 480, milesFrom: 'HAND' }, { driverId, name: 'Jo Kim', from: 'Lincoln, NE', stop: 'Des Moines, IA', miles: 201, milesFrom: 'MAP', line: next.line.driven }], left: { to: 'Chicago, IL', miles: 319, line: next.line.left } });
    // A corrected first stop moves where both stretches meet: neither line is of these places any more.
    await priceMiles(id, { milesDriven: '480', stoppedAt: 'Omaha, NE', lastStoppedAt: 'Des Moines, IA' }); expect((await get(id)).route).toBeNull();
  });

  it('draws only the last stretch when the first was typed, nothing after a stop nobody estimated, and nothing once the load is over', async () => {
    const { id, driverId } = await given(), next = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); await stopped(id, driverId, { estimateId: next.id });
    const route = (await get(id)).route; expect(route.legs.map((leg: Row) => leg.name)).toEqual(['Jo Kim']); expect(route.left.miles).toBe(307);
    const again = await start(), made = await estimate(again); await priceMiles(again, { estimateId: made.id, wholeMiles: '' }); expect((await get(again)).route.left.miles).toBeNull();
    await priceMiles(again, { estimateId: made.id }); await stopped(again, await gives(again)); expect((await get(again)).route).toBeNull();
    await continues(id, { brokerOk: true }); await send('post', `/${id}/delivered`, { version: await version(id), deliveredAt: '2026-12-28T07:20' }); expect((await get(id)).route).toBeNull();
  });

  it('drops only the stretch whose places were corrected, and keeps whoever drove after', async () => {
    const id = await start(), first = await estimate(id); await priceMiles(id, { estimateId: first.id }); const driverId = await gives(id);
    const next = await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' }); await stopped(id, driverId, { estimateId: next.id, miles: '193' });
    expect((await get(id)).route.legs.map((leg: Row) => [leg.name, leg.kind, leg.inAll])).toEqual([['Sam Rivera', 'FIRST', false], ['Jo Kim', 'RECOVERY', false]]);
    await priceMiles(id, { origin: 'Omaha, NE', lastStoppedAt: 'Des Moines, IA' });
    expect((await get(id)).route).toMatchObject({ legs: [{ name: 'Jo Kim', line: next.line.driven }], left: { miles: 307, line: next.line.left } });
  });

  it('ends with whoever stopped last, a first driver who drove on too, and says their miles are all of theirs', async () => {
    const id = await start(), first = await estimate(id); await priceMiles(id, { estimateId: first.id }); await stopped(id, await gives(id), { estimateId: (await estimate(id, { about: 'STOP', stoppedAt: 'Des Moines, IA' })).id, miles: '193' });
    await continues(id, { brokerOk: true }); const last = await estimate(id, { about: 'STOP', stoppedAt: 'Omaha, NE' });
    await send('post', `/${id}/first-stopped`, { version: await version(id), problem: 'TRUCK', stoppedAt: 'Omaha, NE', miles: '600', estimateId: last.id });
    const { route } = await get(id); expect(route.legs.map((leg: Row) => [leg.name, leg.from, leg.stop, leg.miles, leg.inAll])).toEqual([['Jo Kim', 'Lincoln, NE', 'Des Moines, IA', 193, false], ['Sam Rivera', 'Des Moines, IA', 'Omaha, NE', 600, true]]);
    expect(route.left).toEqual({ to: 'Chicago, IL', miles: 207, line: last.line.left });
  });

  it('says how many miles are left without a price', async () => {
    const id = await start(), made = await estimate(id), says = async (body: Row) => (await agents.riley.post(`/api/load-recoveries/${id}/calculate`).set(headers).send(body).expect(200)).body;
    expect(await says({ price: '', wholeMiles: '1000', estimateId: made.id })).toMatchObject({ offer: null, milesLeft: 500, split: { driven: 500 } });
    expect(await says({ price: '', wholeMiles: '1000', milesDriven: '480' })).toMatchObject({ offer: null, milesLeft: 520 });
    expect(await says({ price: '5000', wholeMiles: '', milesDriven: '480' })).toMatchObject({ offer: null, milesLeft: null });
  });

  it('keeps no line for empty miles, and gives the miles when the line can’t be read', async () => {
    const id = await start(); expect((await estimate(id, { about: 'EMPTY', place: 'Omaha, NE' })).line).toBeNull(); expect((map.asked.at(-1)!.body as Row).geometry).toBe(false);
    map.line = 'not a line'; const made = await estimate(id); map.line = undefined; expect(made).toMatchObject({ drivenMiles: 505, line: null });
    await priceMiles(id, { estimateId: made.id }); expect(await get(id)).toMatchObject({ route: null, stretch: { estimate: { id: made.id } } });
  });

  it('never sends an estimate to those who only read, or into an approval', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); await gives(id);
    const WORDS = ['milesFrom', 'stretch', 'stimate', 'found', 'Nebraska', '"line"', '"route"', '25.25'], has = (value: unknown, words = WORDS) => words.filter(word => JSON.stringify(value).includes(word));
    expect(has(await get(id), ['"line"', '"route"', '25.25'])).toHaveLength(3); expect(has((await agents.manager.get(`/api/load-recoveries/${id}`).set(headers).expect(200)).body)).toEqual([]);
    await send('post', `/${id}/delivered`, { version: await version(id), deliveredAt: '2026-12-28T07:20' }); await send('post', `/${id}/approve`, { version: await version(id) });
    const [kept] = await db.query('SELECT * FROM load_recovery_approvals WHERE "recoveryId" = $1', [id]); expect(kept).toBeDefined(); expect(has(kept)).toEqual([]);
    // The list names nothing of an estimate; whose miles they are is on the recovery's own page.
    for (const key of ['riley', 'manager'] as const) expect(has((await agents[key].get('/api/load-recoveries?status=ALL').set(headers).expect(200)).body, ['stretch', 'stimate', 'found', 'Nebraska', '"line"', '"route"', '25.25'])).toEqual([]);
  });

  it('removes an estimate nobody saved after a day, and keeps the one the miles come from', async () => {
    const id = await start(), made = await estimate(id); await priceMiles(id, { estimateId: made.id }); await estimate(id); const empty = await estimate(id, { about: 'EMPTY', place: 'Omaha, NE' });
    await send('post', `/${id}/drivers`, { ...jo({ emptyMiles: '55', estimateId: empty.id }), version: await version(id) });
    expect(await removeUnsavedEstimates(db)).toBe(0); await db.query(`UPDATE load_recovery_estimates SET "createdAt" = now() - interval '25 hours'`);
    expect(await removeUnsavedEstimates(db)).toBe(1); expect((await rows()).map((row: Row) => row.fromPlace).sort()).toEqual(['Denver, CO', 'Omaha, NE']);
  });

  it('refuses to roll slice 5b back while a route line is kept, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryRouteLine1794070000000', previous = names[names.indexOf(mine) - 1];
    await undoTo(db, mine);
    const [{ id }] = await db.query(`INSERT INTO load_recoveries (status, problem, "stoppedAt", "mcId") VALUES ('FINDING', 'TRUCK', 'Lincoln, NE', $1) RETURNING id`, [mcId]);
    await db.query(`INSERT INTO load_recovery_estimates ("recoveryId", "fromPlace", "toPlace", found, "drivenMiles", line) VALUES ($1, 'Omaha, NE', 'Lincoln, NE', '[]', 55, '{}')`, [id]); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query('UPDATE load_recovery_estimates SET line = NULL'); await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);

  it('refuses to roll slice 5a back while anything of its own exists, then rolls back and forward again', async () => {
    const names = migrationNames(db), mine = 'LoadRecoveryEstimates1794060000000', previous = names[names.indexOf(mine) - 1], refuses = () => expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await undoTo(db, mine);
    const [{ id }] = await db.query(`INSERT INTO load_recoveries (status, problem, "stoppedAt", "mcId") VALUES ('FINDING', 'TRUCK', 'Lincoln, NE', $1) RETURNING id`, [mcId]), [{ id: row }] = await db.query(`INSERT INTO load_recovery_drivers ("recoveryId", kind, name) VALUES ($1, 'FIRST', 'Sam Rivera') RETURNING id`, [id]);
    await db.query(`INSERT INTO load_recovery_estimates ("recoveryId", "fromPlace", "toPlace", found, "drivenMiles") VALUES ($1, 'Omaha, NE', 'Lincoln, NE', '[]', 55)`, [id]); await refuses(); await db.query('DELETE FROM load_recovery_estimates');
    for (const [column, value] of [['milesFrom', 'TYPED'], ['fromPlace', 'Lincoln, NE'], ['fromMiles', 0]] as [string, unknown][]) { await db.query(`UPDATE load_recovery_drivers SET "${column}" = $2 WHERE id = $1`, [row, value]); await refuses(); await db.query(`UPDATE load_recovery_drivers SET "${column}" = NULL WHERE id = $1`, [row]); }
    for (const miles of [0, 5000]) await expect(db.query(`INSERT INTO load_recovery_estimates ("recoveryId", "fromPlace", "toPlace", found, "drivenMiles") VALUES ($1, 'a', 'b', '[]', $2)`, [id, miles])).rejects.toThrow('violates check constraint');
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  }, 20000);
});
