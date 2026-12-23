import { createServer, type Server, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigModule, type ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { MfaService } from '../src/modules/auth/mfa.service';
import { RingCentralClient } from '../src/modules/ringcentral/ringcentral.client';
import { RingCentralConnectionsModule, RingCentralConnectionsService, type AddRcConnectionDto, type ReplaceRcCredentialsDto } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralService } from '../src/modules/ringcentral/ringcentral.service';
import { Role, type User } from '../src/modules/users/user.entity';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 89, slices 1b and 1c (docs/workflow/sheets/section-89-ringcentral-mcs.md): MCs' own RingCentral accounts, against a localhost
// fake holding one account per app. Fictional people, example.test emails and 555-01xx numbers only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const EXP = Date.UTC(2027, 2, 22);
const jwtFor = (app: string, claims: object = { exp: EXP / 1000 }) => `${part({ alg: 'RS256' })}.${part({ app, ...claims })}.c2lnbmF0dXJl`;
const MAIN = 'main-client-1234', LAKE = 'lakeside-client-1', RIDGE = 'ridgeline-client', SECRET = 'fictional-secret-5678';
interface Fake { account: string; users: { id: number; email: string; numbers: string[] }[]; permissions?: string[] }

integration('RingCentral connections of other MCs (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, connections: RingCentralConnectionsService, main: RingCentralService, close: () => Promise<void>, base: string;
  let lakeside: string, ridgeline: string, archived: string;
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User;
  /** Each app's own account. */
  let apps: Record<string, Fake>, tokenStatus = 200, usersStatus = 200, whileAsked: (() => Promise<unknown>) | null = null, whileReading: (() => Promise<unknown>) | null = null;
  const asked: { client: string; path: string; email: string | null }[] = [], signIns: { client: string; secret: string; jwt: string | null }[] = [], codes: string[] = [], logged: string[] = [];
  const mfa = { checkManageCode: (_user: User, code: string) => { codes.push(code); return code === '123456' ? Promise.resolve() : Promise.reject(new UnauthorizedException('Invalid verification code')); } };

  beforeAll(async () => {
    for (const level of ['warn', 'log', 'error'] as const) jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')); });
    server = createServer((req, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://fake'), send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (url.pathname === '/restapi/oauth/token') {
        const [client, secret] = Buffer.from((req.headers.authorization ?? '').slice(6), 'base64').toString().split(':');
        asked.push({ client, path: 'token', email: null });
        // What the workspace signs in with, exactly.
        let body = ''; req.on('data', (chunk: Buffer) => { body += chunk.toString(); });
        return void req.on('end', () => { signIns.push({ client, secret, jwt: new URLSearchParams(body).get('assertion') }); if (tokenStatus === 200 && apps[client]) send(200, { access_token: `token.${client}`, expires_in: 3600 }); else send(tokenStatus === 200 ? 401 : tokenStatus, { error_description: 'for lee@lakeside.example.test' }); });
      }
      const client = (req.headers.authorization ?? '').replace('Bearer token.', ''), app = apps[client], email = url.searchParams.get('email');
      asked.push({ client, path: url.pathname, email });
      if (!app) return send(401, {});
      const page = (records: unknown[]) => send(200, { records, paging: { totalPages: 1 } });
      const user = (one: Fake['users'][number]) => ({ id: one.id, extensionNumber: '101', name: 'Fictional Person', type: 'User', status: 'Enabled', contact: { email: one.email, mobilePhone: '+15550100199' } });
      if (url.pathname === '/restapi/v1.0/account/~') return void (whileAsked?.() ?? Promise.resolve()).then(() => send(200, { id: Number(app.account), mainNumber: '+15550100111', serviceInfo: { brand: { name: 'Fictional' } } }));
      if (url.pathname === '/restapi/v1.0/account/~/extension/~') return send(200, { id: 990, extensionNumber: '990', type: 'User', status: 'Enabled' });
      if (url.pathname === '/restapi/v1.0/account/~/extension/~/authz-profile') return send(200, { permissions: (app.permissions ?? ['ReadAccounts']).map(id => ({ permission: { id }, scopes: ['Account'] })) });
      if (url.pathname === '/restapi/v1.0/account/~/extension') return void (whileReading?.() ?? Promise.resolve()).then(() => usersStatus === 200 ? page(app.users.filter(one => !email || one.email === email).map(user)) : send(usersStatus, {}));
      if (url.pathname === '/restapi/v2/accounts/~/phone-numbers') return page(app.users.flatMap(one => one.numbers.map(phoneNumber => ({ phoneNumber, usageType: 'DirectNumber', extension: { id: one.id } }))));
      const own = url.pathname.match(/extension\/(\d+)\/phone-number$/);
      if (own) return page(app.users.filter(one => String(one.id) === own[1]).flatMap(one => one.numbers.map(phoneNumber => ({ phoneNumber, usageType: 'DirectNumber' }))));
      return send(404, {});
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      RINGCENTRAL_CLIENT_ID: MAIN, RINGCENTRAL_CLIENT_SECRET: SECRET, RINGCENTRAL_JWT: jwtFor(MAIN), RINGCENTRAL_API_BASE: base });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    // The administrator's code: MfaService is tested on its own; here "123456" is the right one.
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralConnectionsModule] })
      .overrideProvider(MfaService).useValue(mfa).compile();
    const app = module.createNestApplication(); await app.init();
    connections = app.get(RingCentralConnectionsService); main = app.get(RingCentralService);
    close = async () => { await app.close(); };
    const staff = async (email: string, role: Role) => (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email.replace('@', `.${randomBytes(3).toString('hex')}@`), role]))[0].id as string;
    admin.id = await staff('rcmc.admin@example.test', Role.SYSTEM_ADMIN); itUser.id = await staff('rcmc.it@example.test', Role.IT_SPECIALIST);
    const mc = async (name: string, archivedAt: string | null = null) => (await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ($1::varchar, lower($1::varchar), $2::timestamptz) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = EXCLUDED."archivedAt" RETURNING id`, [name, archivedAt]))[0].id as string;
    lakeside = await mc('Lakeside Ringtest'); ridgeline = await mc('Ridgeline Ringtest'); archived = await mc('Old Harbor Ringtest', '2026-01-01');
  }, 60_000);
  const clear = async () => {
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known', 'rc_connections']) await db.query(`DELETE FROM ${table}`);
    await db.query(`UPDATE rc_settings SET "accountId" = NULL, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL WHERE id = 1`);
    await db.query(`DELETE FROM login_attempts`);
  };
  afterAll(async () => { await clear().catch(() => undefined); await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'rcmc.%@example.test'`).catch(() => undefined); await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); jest.restoreAllMocks(); });
  beforeEach(async () => {
    await clear(); tokenStatus = 200; usersStatus = 200; whileAsked = null; whileReading = null; asked.length = 0; signIns.length = 0; codes.length = 0; logged.length = 0;
    apps = { [MAIN]: { account: '1001', users: [{ id: 1, email: 'alex@example.test', numbers: ['+15550100142'] }] },
      [LAKE]: { account: '2002', users: [{ id: 11, email: 'lee@lakeside.example.test', numbers: ['+15550100156'] }, { id: 12, email: 'sam@lakeside.example.test', numbers: ['+15550100157'] }] },
      [RIDGE]: { account: '3003', users: [] } };
  });
  const dto = (over: Partial<AddRcConnectionDto> = {}): AddRcConnectionDto => ({ mcId: lakeside, clientId: LAKE, clientSecret: SECRET, jwt: jwtFor(LAKE), code: '123456', ...over });
  const add = (over: Partial<AddRcConnectionDto> = {}) => connections.add(admin, dto(over));
  const kept = async () => (await db.query(`SELECT count(*)::integer AS n FROM rc_connections`))[0].n as number;
  /** Refused with these words about this field, nothing kept, and (unless it is the code itself) no code spent. */
  const refuses = async (over: Partial<AddRcConnectionDto>, status: number, reason: string | undefined, words: string, service = connections) => {
    const before = await kept(); codes.length = 0;
    const error = await service.add(admin, dto(over)).catch((failure: unknown) => failure) as { status: number; response: { reason?: string; message: string } };
    expect(error).toMatchObject({ status }); expect(error.response.message).toContain(words); expect(error.response.reason).toBe(reason);
    expect(await kept()).toBe(before); expect(codes).toHaveLength(reason === 'CODE' ? 1 : 0);
  };

  it('is for everyday administrators only', async () => {
    const { id } = await add();
    for (const user of [itUser, { ...admin, emergency: true } as User, { id: itUser.id, role: Role.GENERAL_MANAGER } as User]) {
      for (const call of [() => connections.list(user), () => connections.one(user, id), () => connections.add(user, dto({ mcId: ridgeline })), () => connections.test(user, id), () => connections.remove(user, id, { version: 1, name: 'Lakeside Ringtest' }), () => connections.replaceCredentials(user, id, { version: 1, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' })])
        await expect(call()).rejects.toMatchObject({ status: 404 });
    }
    expect(await kept()).toBe(1); expect(asked).toHaveLength(0);
  });

  it('refuses what the sheet refuses, in its words, before the code is spent', async () => {
    await refuses({ mcId: archived }, 400, 'MC', 'archived or no longer exists');
    await refuses({ mcId: '6f1d2c3b-0000-4000-8000-000000000089' }, 400, 'MC', 'no longer exists');
    for (const jwt of ['not a jwt', 'a.b', 'aGk.aGk.aGk']) await refuses({ jwt }, 400, 'JWT', 'That isn’t a JWT.');
    await refuses({ jwt: jwtFor(LAKE, {}) }, 400, 'JWT', 'This JWT never expires.');
    await refuses({ jwt: jwtFor(LAKE, { exp: EXP / 1000, pad: 'x'.repeat(4200) }) }, 400, 'JWT', 'too long for a JWT');
    // The main account's own app.
    await refuses({ clientId: MAIN }, 409, 'CLIENT_ID', 'already used by another connection. Make a new app in Lakeside Ringtest’s own RingCentral account (steps 4–5).');
    await refuses({ code: '000000' }, 403, 'CODE', 'That code didn’t work.');
    await add();
    await refuses({ clientId: RIDGE }, 409, 'MC', 'Lakeside Ringtest already has a RingCentral connection.');
    await refuses({ mcId: ridgeline }, 409, 'CLIENT_ID', 'already used by another connection');
  });

  it('keeps the secret and JWT encrypted, each for its own field, connection and MC, and never sends or records them', async () => {
    const jwt = jwtFor(LAKE), added = await add({ jwt: `  ${jwt}\n` });
    expect(added).toMatchObject({ state: 'NOT_TESTED', clientId: LAKE, jwtExpiresAt: new Date(EXP), credentialsAddedBy: 'Fictional Staff', checksOn: false, onlyTestUsers: 0, version: 1, mc: { id: lakeside, name: 'Lakeside Ringtest' } });
    const [row] = await db.query(`SELECT * FROM rc_connections WHERE id = $1`, [added.id]);
    expect(row.secretCiphertext).toMatch(/^v1:/); expect(row.jwtCiphertext).toMatch(/^v1:/);
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'RC_CONNECTION_ADDED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toEqual({ connectionId: added.id, mcId: lakeside });
    await connections.test(admin, added.id);
    const list = await connections.list(admin);
    for (const shown of [added, row, list, await connections.one(admin, added.id), logged]) for (const secret of [SECRET, jwt, 'token.']) expect(JSON.stringify(shown)).not.toContain(secret);
    expect(JSON.stringify([added, list])).not.toMatch(/iphertext/);
    expect(list.mcs.map(mc => mc.id)).not.toContain(lakeside); expect(list.mcs.map(mc => mc.id)).not.toContain(archived); expect(list.mcs.map(mc => mc.id)).toContain(ridgeline);
    // Swapped between fields, or moved to another MC, a ciphertext doesn't open: nothing is sent to RingCentral.
    await db.query(`UPDATE rc_connections SET "secretCiphertext" = "jwtCiphertext", "jwtCiphertext" = "secretCiphertext" WHERE id = $1`, [added.id]);
    asked.length = 0;
    expect((await connections.test(admin, added.id)).steps).toEqual([{ key: 'SIGN_IN', ok: false, code: 'KEY_UNREADABLE' }]);
    expect(asked).toHaveLength(0); expect((await connections.one(admin, added.id)).state).toBe('REFUSED');
    await db.query(`UPDATE rc_connections SET "secretCiphertext" = $2, "jwtCiphertext" = $3, "mcId" = $4 WHERE id = $1`, [added.id, row.secretCiphertext, row.jwtCiphertext, ridgeline]);
    expect((await connections.test(admin, added.id)).steps[0]).toMatchObject({ code: 'KEY_UNREADABLE' });
  });

  it('tests with the MC’s own app, keeping counts, safe codes and the account’s id only', async () => {
    const { id } = await add();
    const result = await connections.test(admin, id);
    expect(result).toMatchObject({ passed: true, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: true }, { key: 'READ_USERS', ok: true, count: 2 }, { key: 'READ_NUMBERS', ok: true, count: 2, companyCount: 0 }, { key: 'FIELDS', ok: true }, { key: 'ROLE', ok: true, extension: '990' }] });
    expect(await connections.one(admin, id)).toMatchObject({ state: 'CONNECTED', checksOn: false });
    // The main account was asked for its id only, never its users.
    expect(asked.filter(one => one.client === MAIN && one.path !== 'token').map(one => one.path)).toEqual(['/restapi/v1.0/account/~']);
    const [row] = await db.query(`SELECT row_to_json(c)::text AS kept FROM rc_connections c WHERE id = $1`, [id]);
    expect(row.kept).not.toMatch(/lakeside\.example|55501001|Fictional Person/); expect(JSON.parse(row.kept).accountId).toBe('2002');
    // Nothing is read beyond the test: no copy rows.
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(0);
    // The role is a warning, never a failure.
    apps[LAKE].permissions = ['EditExtensions'];
    expect(await connections.test(admin, id)).toMatchObject({ passed: true, steps: expect.arrayContaining([{ key: 'ROLE', ok: false, extension: '990', code: 'MORE_THAN_READ', warning: true }]) });
  });

  it('refuses the main company’s account and one another MC has, before reading anyone', async () => {
    // An app made in the wrong account: a client ID of its own, so only the test can tell.
    apps[RIDGE].account = '1001';
    const { id } = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
    expect((await connections.test(admin, id)).steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' }]);
    expect(await connections.one(admin, id)).toMatchObject({ state: 'NOT_TESTED' });
    const lake = await add(); await connections.test(admin, lake.id);
    apps[RIDGE].account = '2002';
    expect((await connections.test(admin, id)).steps[1]).toEqual({ key: 'ACCOUNT', ok: false, code: 'OTHER_MC', mcName: 'Lakeside Ringtest' });
    expect(asked.filter(one => one.client === RIDGE && one.path.includes('extension'))).toHaveLength(0);
    // Its own account at last.
    apps[RIDGE].account = '3003';
    expect((await connections.test(admin, id)).passed).toBe(true);
    expect((await connections.one(admin, id)).state).toBe('CONNECTED');
  });

  it('the main account can’t be asked: the MC’s test fails at whose account it is, reads nobody and stays Not tested', async () => {
    apps[RIDGE].account = '1001';
    const { id } = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) }), fake = apps[MAIN];
    // This client's main token may still be cached from an earlier test, so its own account answers 401 as well.
    delete apps[MAIN];
    expect((await connections.test(admin, id)).steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: false, code: 'MAIN_UNKNOWN' }]);
    expect(await connections.one(admin, id)).toMatchObject({ state: 'NOT_TESTED' });
    // An id nobody could compare isn't kept.
    expect((await db.query(`SELECT "accountId" FROM rc_connections WHERE id = $1`, [id]))[0].accountId).toBeNull();
    expect(asked.filter(one => one.client === RIDGE && one.path.includes('extension'))).toHaveLength(0);
    apps[MAIN] = fake;
    expect((await connections.test(admin, id)).steps[1]).toMatchObject({ code: 'MAIN_ACCOUNT' });
  });

  it('an MC connected before the main account was known goes back to Not tested once the main account is found to be the same', async () => {
    const { id } = await add(), other = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
    await connections.test(admin, id); await connections.test(admin, other.id);
    apps[MAIN].account = '2002';
    await main.test(admin);
    expect(await connections.one(admin, id)).toMatchObject({ state: 'NOT_TESTED', lastTest: { passed: false, steps: [{ key: 'SIGN_IN', ok: true }, { key: 'ACCOUNT', ok: false, code: 'MAIN_ACCOUNT' }] } });
    expect((await connections.one(admin, other.id)).state).toBe('CONNECTED');
  });

  it('two MCs’ tests finding the same account at once: the later one is a 409 and keeps nothing', async () => {
    const lake = await add(), { id } = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
    apps[RIDGE].account = '2002';
    whileReading = async () => { whileReading = null; await db.query(`UPDATE rc_connections SET "accountId" = '2002' WHERE id = $1`, [lake.id]); };
    await expect(connections.test(admin, id)).rejects.toMatchObject({ status: 409 });
    expect((await db.query(`SELECT "accountId", "lastTest", "testPassedAt" FROM rc_connections WHERE id = $1`, [id]))[0]).toEqual({ accountId: null, lastTest: null, testPassedAt: null });
    expect((await connections.test(admin, id)).steps[1]).toMatchObject({ code: 'OTHER_MC', mcName: 'Lakeside Ringtest' });
  });

  it('the main account’s own test keeps its id, so its MC check asks it nothing', async () => {
    await main.test(admin);
    expect((await db.query(`SELECT "accountId" FROM rc_settings WHERE id = 1`))[0].accountId).toBe('1001');
    const { id } = await add(); asked.length = 0;
    expect((await connections.test(admin, id)).passed).toBe(true);
    expect(asked.filter(one => one.client === MAIN)).toHaveLength(0);
  });

  it('tells a refused JWT from refused client credentials and from anything else', async () => {
    const { id } = await add();
    usersStatus = 403;
    expect(await connections.test(admin, id)).toMatchObject({ passed: false }); expect((await connections.one(admin, id)).state).toBe('NOT_TESTED');
    usersStatus = 200; tokenStatus = 400;
    await connections.test(admin, id);
    const refused = await connections.one(admin, id);
    expect(refused).toMatchObject({ state: 'REFUSED', refusedCode: 'RC_TOKEN_400' });
    // RingCentral out of reach later keeps which refusal it was, and since when.
    tokenStatus = 503; await connections.test(admin, id);
    expect(await connections.one(admin, id)).toMatchObject({ state: 'REFUSED', refusedCode: 'RC_TOKEN_400', refusedAt: refused.refusedAt });
    tokenStatus = 401; await connections.test(admin, id); expect((await connections.one(admin, id)).refusedCode).toBe('RC_TOKEN_401');
    tokenStatus = 200; await connections.test(admin, id); expect(await connections.one(admin, id)).toMatchObject({ state: 'CONNECTED', refusedAt: null, refusedCode: null });
    // RingCentral's error text held an email: never logged, nor the credentials.
    for (const secret of [SECRET, jwtFor(LAKE), 'lee@lakeside']) expect(JSON.stringify(logged)).not.toContain(secret);
  });

  it('removes the credentials, readings and marks at once, keeps the history, and lets the MC start again', async () => {
    const { id } = await add(), other = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
    await connections.test(admin, id);
    for (const connectionId of [id, other.id, null]) {
      await db.query(`INSERT INTO rc_directory_users (id, status, type, "readAt", "connectionId") VALUES ('11','Enabled','User',now(),$1)`, [connectionId]);
      await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","readAt","connectionId") VALUES ('5550100156','DirectNumber',now(),$1)`, [connectionId]);
    }
    await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100156','x','Fictional',$1,$2)`, [admin.id, id]);
    await expect(connections.remove(admin, id, { version: 1, name: 'Ridgeline Ringtest' })).rejects.toMatchObject({ status: 400 });
    await expect(connections.remove(admin, id, { version: 2, name: 'Lakeside Ringtest' })).rejects.toMatchObject({ status: 409 });
    // Neither refusal touched anything.
    const events = () => db.query(`SELECT metadata FROM staff_security_events WHERE type = 'RC_CONNECTION_REMOVED' AND metadata->>'connectionId' = $1`, [id]);
    expect((await connections.one(admin, id)).state).toBe('CONNECTED'); expect((await db.query(`SELECT "secretCiphertext" FROM rc_connections WHERE id = $1`, [id]))[0].secretCiphertext).toMatch(/^v1:/);
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) expect((await db.query(`SELECT count(*)::integer AS n FROM ${table} WHERE "connectionId" = $1`, [id]))[0].n).toBe(1);
    expect(await events()).toEqual([]);
    expect(await connections.remove(admin, id, { version: 1, name: ' lakeside ringtest ' })).toEqual({ removed: true });
    expect(await events()).toEqual([{ metadata: { connectionId: id, mcId: lakeside } }]);
    const [row] = await db.query(`SELECT * FROM rc_connections WHERE id = $1`, [id]);
    expect(row).toMatchObject({ secretCiphertext: null, jwtCiphertext: null, checksOn: false, onlyEmails: [], lastTest: null, lastTestAt: null, testPassedAt: null, accountId: null, jwtExpiresAt: null, clientId: LAKE, removedBy: admin.id, createdBy: admin.id, mcId: lakeside });
    // Only this MC's rows: the main company's and the other MC's stay.
    for (const table of ['rc_directory_users', 'rc_numbers']) expect(new Set((await db.query(`SELECT "connectionId" FROM ${table}`)).map((one: { connectionId: string | null }) => one.connectionId))).toEqual(new Set([other.id, null]));
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_known`))[0].n).toBe(0);
    for (const call of [() => connections.test(admin, id), () => connections.remove(admin, id, { version: 2, name: 'Lakeside Ringtest' })]) await expect(call()).rejects.toMatchObject({ status: 409, response: { reason: 'REMOVED' } });
    expect((await connections.list(admin)).connections.map(one => one.id)).toEqual([other.id]);
    // The same MC, app and account again: starts at Not tested.
    const again = await add(); expect(again.state).toBe('NOT_TESTED'); expect((await connections.test(admin, again.id)).passed).toBe(true);
  });

  describe('Replace credentials (slice 1c)', () => {
    const NEW_JWT = jwtFor(LAKE, { exp: EXP / 1000 + 86_400, n: 2 });
    const replace = (id: string, over: Partial<ReplaceRcCredentialsDto> = {}, service = connections) => service.replaceCredentials(admin, id, { version: 1, clientId: LAKE, jwt: NEW_JWT, code: '123456', ...over });
    const stored = async (id: string) => (await db.query(`SELECT * FROM rc_connections WHERE id = $1`, [id]))[0];
    /** Refused with these words about this field, the row untouched, no event, and no code spent (unless it is the code itself). */
    const refusesReplace = async (id: string, over: Partial<ReplaceRcCredentialsDto>, status: number, reason: string | undefined, words: string, service = connections) => {
      const before = await stored(id); codes.length = 0;
      const error = await replace(id, over, service).catch((failure: unknown) => failure) as { status: number; response: { reason?: string; message: string } };
      expect(error).toMatchObject({ status }); expect(error.response.message).toContain(words); expect(error.response.reason).toBe(reason);
      expect(await stored(id)).toEqual(before); expect(codes).toHaveLength(reason === 'CODE' ? 1 : 0);
      expect(await db.query(`SELECT 1 FROM staff_security_events WHERE type = 'RC_CREDENTIALS_REPLACED' AND metadata->>'connectionId' = $1`, [id])).toHaveLength(0);
    };

    it('overwrites the JWT, keeps the stored secret, forgets what the old ones found and starts again at Not tested', async () => {
      const { id } = await add();
      tokenStatus = 400; await connections.test(admin, id); tokenStatus = 200;
      await db.query(`UPDATE rc_connections SET "checksOn" = true, "accountId" = '2002', "testPassedAt" = now(), "lastFailureCode" = 'RC_TOKEN_400' WHERE id = $1`, [id]);
      const before = await stored(id), saved = await replace(id);
      expect(saved).toMatchObject({ state: 'NOT_TESTED', version: 2, clientId: LAKE, jwtExpiresAt: new Date(EXP + 86_400_000), lastTest: null, lastTestAt: null, refusedAt: null, refusedCode: null, credentialsAddedBy: 'Fictional Staff', checksOn: true });
      const after = await stored(id);
      expect(after).toMatchObject({ secretCiphertext: before.secretCiphertext, accountId: null, testPassedAt: null, lastFailureCode: null });
      expect(after.jwtCiphertext).not.toBe(before.jwtCiphertext); expect(after.credentialsAddedAt.getTime()).toBeGreaterThan(before.credentialsAddedAt.getTime());
      const [event] = await db.query(`SELECT metadata, "actorId" FROM staff_security_events WHERE type = 'RC_CREDENTIALS_REPLACED' AND metadata->>'connectionId' = $1`, [id]);
      expect(event).toEqual({ actorId: admin.id, metadata: { connectionId: id, mcId: lakeside, clientId: LAKE } });
      for (const shown of [saved, after, logged]) for (const secret of [SECRET, NEW_JWT]) expect(JSON.stringify(shown)).not.toContain(secret);
      signIns.length = 0;
      expect((await connections.test(admin, id)).passed).toBe(true); expect((await connections.one(admin, id)).state).toBe('CONNECTED');
      // The new JWT with the kept secret.
      expect(signIns.filter(one => one.client === LAKE)).toEqual([{ client: LAKE, secret: SECRET, jwt: NEW_JWT }]);
    });

    it('takes a new app with its own secret, and the old Client ID is free for another MC', async () => {
      const { id } = await add();
      apps['lakeside-client-2'] = apps[LAKE]; delete apps[LAKE];
      const before = await stored(id);
      const saved = await replace(id, { clientId: 'lakeside-client-2', clientSecret: 'another-secret-9012' }), after = await stored(id);
      expect(saved).toMatchObject({ clientId: 'lakeside-client-2' }); expect(after.secretCiphertext).not.toBe(before.secretCiphertext);
      signIns.length = 0; const tested = await connections.test(admin, id); expect(tested.passed).toBe(true);
      expect(signIns.filter(one => one.client !== MAIN)).toEqual([{ client: 'lakeside-client-2', secret: 'another-secret-9012', jwt: NEW_JWT }]);
      const events = await db.query(`SELECT metadata FROM staff_security_events WHERE metadata->>'connectionId' = $1`, [id]); expect(events).toHaveLength(2);
      for (const shown of [saved, after, tested, events, logged]) for (const secret of ['another-secret-9012', NEW_JWT]) expect(JSON.stringify(shown)).not.toContain(secret);
      expect((await add({ mcId: ridgeline })).clientId).toBe(LAKE);
    });

    it('refuses in the sheet’s words, before the code is spent', async () => {
      const { id } = await add(); await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
      await refusesReplace(id, { jwt: 'not a jwt' }, 400, 'JWT', 'That isn’t a JWT.');
      await refusesReplace(id, { jwt: jwtFor(LAKE, {}) }, 400, 'JWT', 'This JWT never expires.');
      for (const clientId of [MAIN, RIDGE]) await refusesReplace(id, { clientId, clientSecret: SECRET }, 409, 'CLIENT_ID', 'already used by another connection. Make a new app in Lakeside Ringtest’s own');
      await refusesReplace(id, { clientId: 'lakeside-client-2' }, 400, 'CLIENT_SECRET', 'A new Client ID has its own secret.');
      await refusesReplace(id, { version: 2 }, 409, undefined, 'Someone else changed this connection.');
      await refusesReplace(id, { code: '000000' }, 403, 'CODE', 'That code didn’t work.');
      // Without the key nothing can be encrypted.
      const values: Record<string, string> = { RINGCENTRAL_API_BASE: base }, config = { get: (key: string) => values[key] } as unknown as ConfigService, client = new RingCentralClient(config);
      await refusesReplace(id, {}, 503, 'NO_KEY', 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY', new RingCentralConnectionsService(db, client, new RingCentralService(db, client), mfa as unknown as MfaService, config));
      // A secret stored with another key can't be kept.
      const secret = (await stored(id)).secretCiphertext;
      await db.query(`UPDATE rc_connections SET "secretCiphertext" = "jwtCiphertext" WHERE id = $1`, [id]);
      await refusesReplace(id, {}, 400, 'CLIENT_SECRET', 'The stored secret can’t be opened any more.');
      expect(await replace(id, { clientSecret: SECRET })).toMatchObject({ version: 2 }); expect((await stored(id)).secretCiphertext).not.toBe(secret);
      expect((await connections.test(admin, id)).passed).toBe(true);
      await connections.remove(admin, id, { version: 2, name: 'Lakeside Ringtest' }); codes.length = 0;
      await expect(replace(id, { version: 3 })).rejects.toMatchObject({ status: 409, response: { reason: 'REMOVED' } });
      await expect(replace('6f1d2c3b-0000-4000-8000-000000000089')).rejects.toMatchObject({ status: 404 });
      expect(codes).toHaveLength(0); expect(await stored(id)).toMatchObject({ jwtCiphertext: null, secretCiphertext: null });
    });

    it('two replacements at once: one is kept, the other a 409', async () => {
      const { id } = await add(), results = await Promise.allSettled([replace(id), replace(id, { clientSecret: 'another-secret-9012' })]);
      expect(results.map(result => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
      expect((await stored(id)).version).toBe(2);
    });

    it('two MCs given the same new Client ID at once: one is kept, the other a 409 about the Client ID', async () => {
      const { id } = await add(), other = await add({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
      const results = await Promise.allSettled([id, other.id].map(one => replace(one, { clientId: 'shared-client-1', clientSecret: SECRET })));
      expect((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409, response: { reason: 'CLIENT_ID' } });
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    });

    it('a test started with the old credentials keeps nothing once they are replaced', async () => {
      const { id } = await add(); await main.test(admin);
      whileAsked = async () => { whileAsked = null; await replace(id); };
      await expect(connections.test(admin, id)).rejects.toMatchObject({ status: 409 });
      expect(await stored(id)).toMatchObject({ lastTest: null, testPassedAt: null, accountId: null, refusedAt: null });
    });
  });

  it('a connection removed while RingCentral answers keeps nothing of the test', async () => {
    const { id } = await add();
    await main.test(admin);
    whileAsked = async () => { whileAsked = null; await connections.remove(admin, id, { version: 1, name: 'Lakeside Ringtest' }); };
    await expect(connections.test(admin, id)).rejects.toMatchObject({ status: 409 });
    expect((await db.query(`SELECT "lastTest", "testPassedAt" FROM rc_connections WHERE id = $1`, [id]))[0]).toEqual({ lastTest: null, testPassedAt: null });
  });

  it('two administrators adding at once: one connection, the other a 409', async () => {
    for (const second of [{}, { mcId: ridgeline }]) {
      await clear();
      const results = await Promise.allSettled([add(), add(second)]);
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
      expect((results.find(result => result.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
      expect(await kept()).toBe(1);
    }
  });

  it('shares the 10 tests in 15 minutes with the main account', async () => {
    const { id } = await add();
    for (let n = 0; n < 5; n++) { await main.test(admin); await connections.test(admin, id); }
    asked.length = 0;
    await expect(connections.test(admin, id)).rejects.toMatchObject({ status: 429 }); await expect(main.test(admin)).rejects.toMatchObject({ status: 429 });
    expect(asked).toHaveLength(0);
  });

  describe('by deployment', () => {
    /** The service as another deployment has it (validateEnvironment is tested on its own). */
    const as = (over: Record<string, string | undefined>) => {
      const values: Record<string, string | undefined> = { RINGCENTRAL_API_BASE: base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'), ...over };
      const config = { get: (key: string) => values[key] } as unknown as ConfigService, client = new RingCentralClient(config);
      return new RingCentralConnectionsService(db, client, new RingCentralService(db, client), mfa as unknown as MfaService, config);
    };
    it('needs its encryption key; the main account works without it', async () => {
      const service = as({ RINGCENTRAL_KEYS_ENCRYPTION_KEY: undefined });
      expect((await service.list(admin)).encryptionReady).toBe(false);
      await refuses({}, 503, 'NO_KEY', 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY', service);
      expect((await main.test(admin)).passed).toBe(true);
    });
    it('with no main account set up there is nothing to compare with, and the result says so', async () => {
      const service = as({}), { id } = await service.add(admin, dto());
      expect(await service.test(admin, id)).toMatchObject({ passed: true, steps: expect.arrayContaining([{ key: 'ACCOUNT', ok: true, code: 'MAIN_NOT_SET_UP' }]) });
    });
    it('an MC whose account was tested here as the main one connects as itself once those credentials are gone', async () => {
      const service = as({}), { id } = await service.add(admin, dto());
      await service.test(admin, id);
      await db.query(`UPDATE rc_settings SET "accountId" = (SELECT "accountId" FROM rc_connections WHERE id = $1) WHERE id = 1`, [id]);
      expect((await db.query(`SELECT "accountId" FROM rc_settings WHERE id = 1`))[0].accountId).toBeTruthy();
      expect((await service.test(admin, id)).passed).toBe(true);
      expect((await db.query(`SELECT "accountId" FROM rc_settings WHERE id = 1`))[0].accountId).toBeNull();
    });
    it('production takes no test users', async () => {
      await refuses({ onlyEmails: ['lee@lakeside.example.test'] }, 400, 'EMAILS', 'Test users are for staging only.', as({ DEPLOYMENT_PURPOSE: 'production' }));
      expect((await as({ DEPLOYMENT_PURPOSE: 'production' }).list(admin)).needsTestUsers).toBe(false);
    });
    it('staging needs test users and asks only for them, and with none listed asks nothing', async () => {
      const staging = as({ DEPLOYMENT_PURPOSE: 'staging' });
      expect((await staging.list(admin)).needsTestUsers).toBe(true);
      await refuses({}, 400, 'EMAILS', 'List the test users’ emails first', staging);
      await refuses({ onlyEmails: ['not an email'] }, 400, 'EMAILS', 'Enter each test user’s email', staging);
      const { id, onlyTestUsers } = await staging.add(admin, dto({ onlyEmails: [' Lee@lakeside.example.test', 'lee@lakeside.example.test'] }));
      expect(onlyTestUsers).toBe(1); asked.length = 0;
      expect(await staging.test(admin, id)).toMatchObject({ passed: true, steps: expect.arrayContaining([{ key: 'READ_USERS', ok: true, count: 1 }]) });
      // Never the whole list, nor the account's numbers; Sam is never asked for.
      expect(asked.filter(one => one.path === '/restapi/v1.0/account/~/extension').map(one => one.email)).toEqual(['lee@lakeside.example.test']);
      expect(asked.some(one => one.path.startsWith('/restapi/v2/') || one.path.includes('/12/'))).toBe(false);
      // New credentials keep the list: still only the test user.
      await staging.replaceCredentials(admin, id, { version: 1, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' }); asked.length = 0;
      expect((await db.query(`SELECT "onlyEmails" FROM rc_connections WHERE id = $1`, [id]))[0].onlyEmails).toEqual(['lee@lakeside.example.test']);
      expect((await staging.test(admin, id)).passed).toBe(true); expect(asked.filter(one => one.path === '/restapi/v1.0/account/~/extension').map(one => one.email)).toEqual(['lee@lakeside.example.test']);
      // A cleared list (whatever the row holds) reads nothing, not even a token.
      await db.query(`UPDATE rc_connections SET "onlyEmails" = '[]' WHERE id = $1`, [id]); asked.length = 0;
      expect((await staging.test(admin, id)).steps).toEqual([{ key: 'SIGN_IN', ok: false, code: 'NOT_LISTED' }]);
      expect(asked).toHaveLength(0);
    });
  });

  it('refuses to roll back while a connection exists, removed ones too, then rolls back and forward again', async () => {
    const name = 'RingCentralMcConnections1793950000000', names = migrationNames(db);
    const { id } = await add(); await connections.remove(admin, id, { version: 1, name: 'Lakeside Ringtest' });
    await undoTo(db, name); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`DELETE FROM rc_connections`);
    const previous = names[names.indexOf(name) - 1];
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
