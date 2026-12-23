import { randomBytes } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { RingCentralModule } from '../src/modules/ringcentral/ringcentral.module';
import { RingCentralService } from '../src/modules/ringcentral/ringcentral.service';
import { Role, type User } from '../src/modules/users/user.entity';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 85, slice 1 (option A, approved Dec 21, 2026): Settings › RingCentral against a local fake of RingCentral, in a
// dedicated *_test database. Fictional people, example.test addresses and 555-01xx numbers only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const JWT = `${part({ alg: 'RS256' })}.${part({ exp: Date.UTC(2027, 2, 22) / 1000 })}.c2lnbmF0dXJl`;

integration('RingCentral settings (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, rc: RingCentralService, close: () => Promise<void>;
  let tokenStatus = 200, tokens = 0, usersStatus = 200, permissions: { permission: { id: string }; scopes: string[] }[] = [{ permission: { id: 'ReadAccounts' }, scopes: ['Account'] }];
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User;
  const send = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      if (url.pathname === '/restapi/oauth/token') tokens++;
      if (url.pathname === '/restapi/oauth/token') return tokenStatus === 200 ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : send(res, tokenStatus, { error: 'invalid_grant', error_description: 'for alex.kim@example.test' });
      if (req.headers.authorization !== 'Bearer fake-token') return send(res, 401, {});
      if (url.pathname === '/restapi/v1.0/account/~/extension' && usersStatus !== 200) return send(res, usersStatus, { message: 'no rights for alex.kim@example.test' });
      if (url.pathname === '/restapi/v1.0/account/~/extension') return send(res, 200, { records: [
        { id: 101, extensionNumber: '214', name: 'Alex Kim', type: 'User', status: 'Enabled', contact: { email: 'alex.kim@example.test', mobilePhone: '+15550100199', businessAddress: { street: '1 Fictional Way' } } },
        { id: 102, extensionNumber: '215', name: 'Casey Hart', type: 'User', status: 'Disabled', contact: { email: 'casey.hart@example.test' } }], paging: { totalPages: 1 } });
      if (url.pathname === '/restapi/v2/accounts/~/phone-numbers') return send(res, 200, { records: [
        { phoneNumber: '+15550100142', usageType: 'DirectNumber', extension: { id: 101 } }, { phoneNumber: '+15550100143', usageType: 'DirectNumber', extension: { id: 102 } },
        { phoneNumber: '+15550100100', usageType: 'MainCompanyNumber' }, { phoneNumber: '+15550100197', usageType: 'ForwardedNumber', extension: { id: 101 } }], paging: { totalPages: 1 } });
      if (url.pathname === '/restapi/v1.0/account/~/extension/~') return send(res, 200, { id: 990, extensionNumber: '990', name: 'UGEM Workspace', type: 'User', status: 'Enabled', contact: { email: 'integration@example.test' } });
      if (url.pathname === '/restapi/v1.0/account/~/extension/~/authz-profile') return send(res, 200, { permissions });
      return send(res, 404, {});
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      RINGCENTRAL_CLIENT_ID: 'fictional-client-1234', RINGCENTRAL_CLIENT_SECRET: 'fictional-secret-5678', RINGCENTRAL_JWT: JWT,
      RINGCENTRAL_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    rc = app.get(RingCentralService);
    close = async () => { await app.close(); };
    await db.query(`UPDATE rc_settings SET "checksOn" = false, version = 1, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL, "lastFailureCode" = NULL WHERE id = 1`);
    const staff = async (email: string, role: string) => {
      const [found] = await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
      if (found) { await db.query(`UPDATE users SET status = 'ACTIVE', role = $2 WHERE id = $1`, [found.id, role]); return found.id as string; }
      return (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id as string;
    };
    admin.id = await staff('rc.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('rc.it@example.test', 'IT_SPECIALIST');
    await db.query(`DELETE FROM login_attempts`);
  }, 60000);
  // Leaves rc_settings as a fresh database has it, so another suite can roll RingCentralSettings back.
  // Each test starts with a fresh Test connection limit, so adding tests never trips the 10-in-15-minutes refusal.
  beforeEach(async () => { await db.query(`DELETE FROM login_attempts`); });
  /** A refusal that changes nothing: the error, its words, the version kept and no new security event. */
  const expectRefusalKeeps = async (action: () => Promise<unknown>, type: new (...args: never[]) => Error, words: string, version: number) => {
    const [{ n }] = await db.query(`SELECT count(*)::integer AS n FROM staff_security_events WHERE type = 'RC_SETTINGS_CHANGED'`);
    const error = await action().catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(type);
    expect((error as Error).message).toContain(words);
    expect((await rc.settings(admin)).version).toBe(version);
    expect((await db.query(`SELECT count(*)::integer AS n FROM staff_security_events WHERE type = 'RC_SETTINGS_CHANGED'`))[0].n).toBe(n);
  };
  afterAll(async () => {
    await db?.query(`UPDATE rc_settings SET "checksOn" = false, version = 1, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL, "lastFailureCode" = NULL, "updatedBy" = NULL, "updatedAt" = NULL WHERE id = 1`).catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'rc.%@example.test'`).catch(() => undefined);
    await close?.(); await db?.destroy(); await new Promise(done => server?.close(done));
  });

  it('keeps the settings to administrators, and starts not configured with the checks off', async () => {
    await expect(rc.settings(itUser)).rejects.toBeInstanceOf(NotFoundException);
    await expect(rc.update(itUser, { version: 1, checksOn: true })).rejects.toThrow('Not Found');
    await expect(rc.test(itUser)).rejects.toThrow('Not Found');
    expect(await rc.settings(admin)).toMatchObject({ version: 1, checksOn: false, state: 'NOT_CONFIGURED', configured: true, jwtExpiresAt: new Date(Date.UTC(2027, 2, 22)), onlyTestUsers: 0, lastTest: null });
    // Turning the checks on before a passing test is refused with the sheet's words.
    await expectRefusalKeeps(() => rc.update(admin, { version: 1, checksOn: true }), BadRequestException, 'Connect RingCentral first: run Test connection.', 1);
  });

  it('tests the connection, keeping counts and safe codes only, and then lets the checks go on', async () => {
    const result = await rc.test(admin);
    expect(result.passed).toBe(true);
    expect(result.steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 2 }, { key: 'READ_NUMBERS', ok: true, count: 2, companyCount: 1 },
      { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true, extension: '990' }]);
    const [row] = await db.query(`SELECT row_to_json(rc_settings)::text AS kept FROM rc_settings WHERE id = 1`);
    // Nothing RingCentral said about a person is kept: no names, emails, numbers or addresses.
    expect(row.kept).not.toMatch(/example\.test|5550100|Fictional Way|Alex|Casey|fake-token/);
    expect((await rc.settings(admin)).state).toBe('CONNECTED');
    expect(await rc.update(admin, { version: 1, checksOn: true })).toEqual({ version: 2 });
    await expect(rc.update(admin, { version: 1, checksOn: false })).rejects.toBeInstanceOf(ConflictException);
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'RC_SETTINGS_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toEqual({ fields: ['checksOn'], checksOn: true });
    // The same value again changes nothing and records nothing.
    expect(await rc.update(admin, { version: 2, checksOn: true })).toEqual({ version: 2 });
    expect((await rc.settings(admin)).updatedBy).toBe('Fictional Staff');
  });

  it('warns, without failing, when the integration user’s role can do more than read', async () => {
    permissions = [{ permission: { id: 'EditExtensions' }, scopes: ['Account'] }];
    const result = await rc.test(admin);
    expect(result.passed).toBe(true);
    expect(result.steps.at(-1)).toEqual({ key: 'ROLE', ok: false, extension: '990', code: 'MORE_THAN_READ', warning: true });
    permissions = [{ permission: { id: 'ReadAccounts' }, scopes: ['Account'] }];
  });

  it('marks the JWT refused until a later test passes; the checks can still go off', async () => {
    tokenStatus = 400;
    const refused = await rc.test(admin);
    expect(refused).toMatchObject({ passed: false, steps: [{ key: 'SIGN_IN', ok: false, code: 'RC_TOKEN_400' }] });
    const settings = await rc.settings(admin);
    expect(settings).toMatchObject({ state: 'REFUSED', refusedCode: 'RC_TOKEN_400', checksOn: true });
    const since = settings.refusedAt;
    // While refused the checks go off but not on again: refused, nothing changed.
    expect(await rc.update(admin, { version: 2, checksOn: false })).toEqual({ version: 3 });
    await expectRefusalKeeps(() => rc.update(admin, { version: 3, checksOn: true }), BadRequestException, 'Connect RingCentral first', 3);
    // A second refusal keeps when it started; a later failure of another kind keeps which refusal it was.
    await rc.test(admin);
    expect((await rc.settings(admin)).refusedAt).toEqual(since);
    tokenStatus = 503;
    await rc.test(admin);
    expect(await rc.settings(admin)).toMatchObject({ state: 'REFUSED', refusedCode: 'RC_TOKEN_400', lastTest: { passed: false }, refusedAt: since });
    tokenStatus = 200;
    await rc.test(admin);
    expect(await rc.settings(admin)).toMatchObject({ state: 'CONNECTED', refusedAt: null, refusedCode: null });
    expect((await rc.settings(admin)).checksOn).toBe(false);
  });

  it('a test that fails reading users is no pass: it keeps the stored state and records the code', async () => {
    usersStatus = 403;
    const failed = await rc.test(admin);
    usersStatus = 200;
    expect(failed).toMatchObject({ passed: false, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: false, code: 'RC_403' }] });
    // An earlier pass still stands (only a refused JWT disconnects), and the failure shows on the page.
    // The read's own failure code is the read's: a test never writes it.
    expect(await rc.settings(admin)).toMatchObject({ state: 'CONNECTED', lastFailureCode: null, lastTest: { passed: false } });
    // On a fresh connection that never passed, the same failure leaves it not connected and the switch off.
    await db.query(`UPDATE rc_settings SET "testPassedAt" = NULL WHERE id = 1`);
    usersStatus = 403; await rc.test(admin); usersStatus = 200;
    const { version } = await rc.settings(admin);
    expect((await rc.settings(admin)).state).toBe('NOT_CONFIGURED');
    await expectRefusalKeeps(() => rc.update(admin, { version, checksOn: true }), BadRequestException, 'Connect RingCentral first', version);
    await rc.test(admin);
  });

  it('two saves at once: one wins, the other gets 409', async () => {
    const { version } = await rc.settings(admin);
    const results = await Promise.allSettled([rc.update(admin, { version, checksOn: true }), rc.update(admin, { version, checksOn: true })]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(ConflictException);
    expect(await rc.settings(admin)).toMatchObject({ version: version + 1, checksOn: true });
    await rc.update(admin, { version: version + 1, checksOn: false });
  });

  it('lets the emergency administrator turn the checks off, never on (section 89, slice 1a)', async () => {
    const emergency = { ...admin, emergency: true } as User, { version } = await rc.settings(admin);
    expect(await rc.settings(emergency)).toMatchObject({ canTurnOn: false, checksOn: false, state: 'CONNECTED' });
    expect((await rc.settings(admin)).canTurnOn).toBe(true);
    await expectRefusalKeeps(() => rc.update(emergency, { version, checksOn: true }), ForbiddenException, 'The emergency account can only turn the checks off.', version);
    await rc.update(admin, { version, checksOn: true });
    expect(await rc.update(emergency, { version: version + 1, checksOn: false })).toEqual({ version: version + 2 });
    expect((await rc.settings(admin)).checksOn).toBe(false);
  });

  it('allows 10 tests per person per 15 minutes', async () => {
    await db.query(`DELETE FROM login_attempts`);
    for (let n = 0; n < 10; n++) await rc.test(admin);
    const before = tokens, { lastTestAt } = await rc.settings(admin);
    const refused = await rc.test(admin).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(HttpException);
    expect((refused as HttpException).getStatus()).toBe(429);
    expect((refused as HttpException).message).toBe('Too many tests. Try again in a few minutes.');
    // Refused before anything is asked of RingCentral or stored.
    expect(tokens).toBe(before);
    expect((await rc.settings(admin)).lastTestAt).toEqual(lastTestAt);
    await db.query(`DELETE FROM login_attempts`);
  });

  it('refuses to roll back once the settings changed, and rolls back from a fresh row', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralSettings1793890000000') - 1];
    await undoTo(db, 'RingCentralSettings1793890000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`UPDATE rc_settings SET "checksOn" = false, version = 1 WHERE id = 1`);
    await undoTo(db, previous);
    expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations();
    expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
