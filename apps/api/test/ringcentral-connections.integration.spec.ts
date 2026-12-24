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
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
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
  let db: DataSource, server: Server, connections: RingCentralConnectionsService, reads: RingCentralReadService, main: RingCentralService, close: () => Promise<void>, base: string;
  let lakeside: string, ridgeline: string, archived: string;
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User;
  const encryptionKey = randomBytes(32).toString('base64');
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
      const one = url.pathname.match(/extension\/(\d+)$/), them = app.users.find(each => String(each.id) === one?.[1]);
      if (them) return void (whileReading?.() ?? Promise.resolve()).then(() => send(200, user(them)));
      const own = url.pathname.match(/extension\/(\d+)\/phone-number$/);
      if (own) return page(app.users.filter(one => String(one.id) === own[1]).flatMap(one => one.numbers.map(phoneNumber => ({ phoneNumber, usageType: 'DirectNumber' }))));
      return send(404, {});
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, RINGCENTRAL_KEYS_ENCRYPTION_KEY: encryptionKey,
      // The main company's domain, set with Google's sign-in client (nothing calls Google here).
      GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_OIDC_BASE: 'http://127.0.0.1:9',
      RINGCENTRAL_CLIENT_ID: MAIN, RINGCENTRAL_CLIENT_SECRET: SECRET, RINGCENTRAL_JWT: jwtFor(MAIN), RINGCENTRAL_API_BASE: base });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    // The administrator's code: MfaService is tested on its own; here "123456" is the right one.
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralConnectionsModule] })
      .overrideProvider(MfaService).useValue(mfa).compile();
    const app = module.createNestApplication(); await app.init();
    connections = app.get(RingCentralConnectionsService); reads = app.get(RingCentralReadService); main = app.get(RingCentralService);
    close = async () => { await app.close(); };
    const staff = async (email: string, role: Role) => (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email.replace('@', `.${randomBytes(3).toString('hex')}@`), role]))[0].id as string;
    admin.id = await staff('rcmc.admin@example.test', Role.SYSTEM_ADMIN); itUser.id = await staff('rcmc.it@example.test', Role.IT_SPECIALIST);
    const mc = async (name: string, archivedAt: string | null = null) => (await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ($1::varchar, lower($1::varchar), $2::timestamptz) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = EXCLUDED."archivedAt" RETURNING id`, [name, archivedAt]))[0].id as string;
    lakeside = await mc('Lakeside Ringtest'); ridgeline = await mc('Ridgeline Ringtest'); archived = await mc('Old Harbor Ringtest', '2026-01-01');
  }, 60_000);
  const clear = async () => {
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known', 'rc_connections']) await db.query(`DELETE FROM ${table}`);
    await db.query(`UPDATE rc_settings SET "checksOn" = false, "lastFailureCode" = NULL, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "accountId" = NULL, "lastTestAt" = NULL, "lastTest" = NULL, "testPassedAt" = NULL, "refusedAt" = NULL, "refusedCode" = NULL WHERE id = 1`);
    await db.query(`DELETE FROM login_attempts`);
  };
  afterAll(async () => { await clear().catch(() => undefined); await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'rcmc.%@example.test'`).catch(() => undefined); await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); jest.restoreAllMocks(); });
  beforeEach(async () => {
    await clear(); tokenStatus = 200; usersStatus = 200; whileAsked = null; whileReading = null; asked.length = 0; signIns.length = 0; codes.length = 0; logged.length = 0;
    apps = { [MAIN]: { account: '1001', users: [{ id: 1, email: 'alex@example.test', numbers: ['+15550100142'] }] },
      [LAKE]: { account: '2002', users: [{ id: 11, email: 'lee@lakeside.example.test', numbers: ['+15550100156'] }, { id: 12, email: 'sam@lakeside.example.test', numbers: ['+15550100157'] }] },
      [RIDGE]: { account: '3003', users: [] } };
  });
  /** The services as another deployment's settings make them. */
  const deployed = (config: ConfigService) => {
    const client = new RingCentralClient(config), accounts = new RingCentralAccounts(db, client, config), reads = new RingCentralReadService(db, accounts, config);
    return { reads, service: new RingCentralConnectionsService(db, client, accounts, reads, new RingCentralService(db, client), mfa as unknown as MfaService, config) };
  };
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
      const values: Record<string, string> = { RINGCENTRAL_API_BASE: base }, config = { get: (key: string) => values[key] } as unknown as ConfigService;
      await refusesReplace(id, {}, 503, 'NO_KEY', 'Add RINGCENTRAL_KEYS_ENCRYPTION_KEY', deployed(config).service);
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

  describe('Read-only checks (slice 2a)', () => {
    /** Lakeside connected, tested and with its checks on (version 2). */
    const on = async (over: Partial<AddRcConnectionDto> = {}) => {
      const { id } = await add(over); await connections.test(admin, id);
      await connections.update(admin, id, { version: 1, checksOn: true });
      return id;
    };
    const stored = async (id: string) => (await db.query(`SELECT * FROM rc_connections WHERE id = $1`, [id]))[0];
    const held = async (id: string | null) => (await db.query(`SELECT u.id FROM rc_directory_users u WHERE u."connectionId" IS NOT DISTINCT FROM $1 ORDER BY 1`, [id])).map((row: { id: string }) => row.id) as string[];
    const marked = async (id: string | null) => (await db.query(`SELECT count(*)::integer AS n FROM rc_known WHERE "connectionId" IS NOT DISTINCT FROM $1`, [id]))[0].n as number;
    const mark = (id: string | null, key = '5550100156') => db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE',$3,'x','Fictional',$1,$2)`, [admin.id, id, key]);
    const daytime = () => { const at = new Date(Date.now() + 2 * 86_400_000); at.setUTCHours(18, 0, 0, 0); while ([0, 6].includes(at.getUTCDay())) at.setUTCDate(at.getUTCDate() + 1); return at; };
    let version = 0;
    /** A setup's RingCentral step for someone fictional, with their number and email. */
    const setup = async (number: string | null, email: string | null, status = 'COMPLETED') => {
      const memberId = (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Lee','Rcmcs','ACTIVE','DISPATCHER',now() - interval '90 days') RETURNING id`))[0].id as string;
      const id = (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"assignedRingCentralPhoneNumber","ringCentralExtension","companyEmail") VALUES ('RESTORE',$1,$2,$2,'{}',$3,'101',$4) RETURNING id`, [memberId, admin.id, number, email]))[0].id as string;
      await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL',$2)`, [id, status]);
      return { id, memberId };
    };
    /** This server's key and RingCentral, with no main company account and nothing cached. */
    const deployedConfig = () => ({ get: (key: string) => ({ RINGCENTRAL_API_BASE: base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: encryptionKey, GOOGLE_WORKSPACE_DOMAIN: 'example.test' } as Record<string, string>)[key] }) as unknown as ConfigService;
    const line = (id: string, force = false) => reads.forChecklist(itUser, 'setup', id, force);
    afterEach(async () => {
      const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Rcmcs'`;
      await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" IN (SELECT id FROM it_onboarding_requests WHERE "memberId" IN (${ours}))`); await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (${ours})`);
      await db.query(`DELETE FROM member_company_accounts WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Rcmcs'`);
      await db.query(`DELETE FROM google_connections WHERE domain = 'lakeside.example.test'`);
    });

    it('turns on only after a passed test, off always, and is for everyday administrators', async () => {
      const { id } = await add(), change = (checksOn: boolean, version: number, user = admin) => connections.update(user, id, { version, checksOn });
      await expect(change(true, 1)).rejects.toMatchObject({ status: 400, message: 'Run Test connection first.' });
      await expect(connections.read(admin, id)).rejects.toMatchObject({ status: 400 });
      await connections.test(admin, id);
      await expect(change(true, 7)).rejects.toMatchObject({ status: 409 });
      for (const user of [itUser, { ...admin, emergency: true } as User]) { await expect(change(true, 1, user)).rejects.toMatchObject({ status: 404 }); await expect(connections.read(user, id)).rejects.toMatchObject({ status: 404 }); }
      expect(await change(true, 1)).toMatchObject({ checksOn: true, version: 2, state: 'CONNECTED' });
      expect((await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'RC_CONNECTION_CHANGED' AND metadata->>'connectionId' = $1`, [id])).map((row: { metadata: object }) => row.metadata)).toEqual([{ connectionId: id, mcId: lakeside, fields: ['checksOn'], checksOn: true }]);
      expect(await connections.read(admin, id)).toMatchObject({ read: true, users: 2, numbers: 2, readAt: expect.any(Date) });
      await mark(id); expect(await connections.one(admin, id)).toMatchObject({ lastReadUsers: 2, lastReadNumbers: 2, marks: 1, emptiesAt: expect.any(Date) });
      // Refused credentials: on is refused, off isn't, and off empties the copy and the marks.
      await db.query(`UPDATE rc_connections SET "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_401' WHERE id = $1`, [id]);
      expect(await change(false, 2)).toMatchObject({ checksOn: false, version: 3, lastReadAt: null, lastReadUsers: null, marks: 0, emptiesAt: null });
      expect([await held(id), await marked(id)]).toEqual([[], 0]);
      await expect(change(true, 3)).rejects.toMatchObject({ status: 400 });
    });

    it('reads its own account only, never the main one’s rows, at most once a minute by hand', async () => {
      const id = await on(), other = await on({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
      await db.query(`INSERT INTO rc_directory_users (id, status, type, "readAt") VALUES ('11','Disabled','User',now())`); await mark(null, '5550100142'); asked.length = 0;
      expect((await connections.read(admin, id)).read).toBe(true);
      expect(new Set(asked.map(one => one.client))).toEqual(new Set([LAKE]));
      expect([await held(id), await held(other), await held(null)]).toEqual([['11', '12'], [], ['11']]);
      expect((await stored(id)).copyAccountId).toBe('2002');
      expect(await connections.read(admin, id)).toMatchObject({ read: false, recent: true, users: 2, numbers: 2 });
      // An MC's read is on its connection, never the main company's job.
      expect(await db.query(`SELECT 1 FROM job_runs WHERE job = 'RC_READ' AND "lastRunAt" > now() - interval '3 seconds'`)).toEqual([]);
      expect(await marked(null)).toBe(1);
    });

    it('the timer reads every MC in its own time; one failing or refused never stops another', async () => {
      const id = await on(), other = await on({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
      apps[RIDGE].users = [{ id: 31, email: 'robin@ridgeline.example.test', numbers: ['+15550100161'] }];
      const at = daytime(), lake = apps[LAKE]; delete apps[LAKE];
      await reads.tick(at);
      expect([await held(id), await held(other)]).toEqual([[], ['31']]);
      expect(await stored(id)).toMatchObject({ refusedAt: expect.any(Date), refusedCode: 'RC_TOKEN_401', checksOn: true });
      expect((await db.query(`SELECT "refusedAt" FROM rc_settings WHERE id = 1`))[0].refusedAt).toBeNull();
      expect(await connections.one(admin, id)).toMatchObject({ state: 'REFUSED' });
      // Paused: not asked again until a test passes, then it reads by itself.
      asked.length = 0; await reads.tick(new Date(at.getTime() + 7_200_000));
      expect(asked.filter(one => one.client === LAKE)).toEqual([]);
      apps[LAKE] = lake; await connections.test(admin, id);
      await reads.tick(new Date(at.getTime() + 7_200_000));
      expect(await held(id)).toEqual(['11', '12']);
      // 30 days without a good read empties that MC's only.
      await db.query(`UPDATE rc_connections SET "lastGoodReadAt" = now() - interval '31 days' WHERE id = $1`, [id]); await mark(id);
      const night = new Date(); night.setUTCHours(8, 0, 0, 0);
      await reads.tick(night);
      expect([await held(id), await marked(id), await held(other)]).toEqual([[], 0, ['31']]);
    });

    it('keeps nothing from a read that was under way when the checks went off, or the connection was removed or its credentials replaced', async () => {
      const changes: ((id: string) => Promise<unknown>)[] = [id => connections.update(admin, id, { version: 2, checksOn: false }),
        id => connections.replaceCredentials(admin, id, { version: 2, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' }), id => connections.remove(admin, id, { version: 2, name: 'Lakeside Ringtest' }),
        // Readable again before the read ends: only its version says the read is of something older.
        async id => { await connections.update(admin, id, { version: 2, checksOn: false }); await connections.update(admin, id, { version: 3, checksOn: true }); },
        async id => { await connections.replaceCredentials(admin, id, { version: 2, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' }); apps[LAKE].account = '4004'; expect((await connections.test(admin, id)).passed).toBe(true); },
        // Found to be the main company's account.
        async () => { apps[MAIN].account = apps[LAKE].account; await main.test(admin); }];
      for (const change of changes) {
        await db.query('DELETE FROM rc_connections'); apps[MAIN].account = '1001'; const id = await on();
        whileReading = async () => { whileReading = null; await change(id); };
        expect((await connections.read(admin, id)).read).toBe(false);
        expect(await held(id)).toEqual([]); expect(await stored(id)).toMatchObject({ lastReadAt: null, readingUntil: null, copyAccountId: null });
      }
    });

    it('one person looked up from a checklist is kept by the same rules: nothing after Remove, and emptied once a test finds another account', async () => {
      await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext") VALUES ('lakeside.example.test', $1, 'reader@lakeside.example.test', 'x')`, [lakeside]);
      const id = await on(), { id: checklist } = await setup(null, 'lee@lakeside.example.test', 'PENDING');
      // No full read yet: the one person's row still says which account it is of.
      expect(await line(checklist)).toMatchObject({ mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'ENABLED', byEmail: true } } });
      expect(await held(id)).toEqual(['11']); expect(await stored(id)).toMatchObject({ copyAccountId: '2002', lastReadAt: null });
      await connections.replaceCredentials(admin, id, { version: 2, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' });
      apps[LAKE].account = '4004'; expect((await connections.test(admin, id)).passed).toBe(true);
      expect(await held(id)).toEqual([]); expect(await stored(id)).toMatchObject({ copyAccountId: null });
      whileReading = async () => { whileReading = null; await connections.remove(admin, id, { version: 3, name: 'Lakeside Ringtest' }); };
      // Nor is the person RingCentral just named said to be missing.
      expect(await line(checklist, true)).toMatchObject({ reachable: false, lines: {} });
      expect(await held(id)).toEqual([]);
    });

    it('RingCentral refusing a Check now pauses that MC’s checks only, and says what it refused', async () => {
      const id = await on(); await connections.read(admin, id);
      const { id: checklist } = await setup('(555) 010-0156', 'lee@lakeside.example.test');
      // A new client, so it signs in again.
      const fresh = deployed(deployedConfig()); tokenStatus = 400;
      expect(await fresh.reads.forChecklist(itUser, 'setup', checklist, true)).toMatchObject({ byHand: true, why: 'REFUSED', refused: true, refusedCode: 'RC_TOKEN_400', mcName: 'Lakeside Ringtest', lines: {} });
      expect(await connections.one(admin, id)).toMatchObject({ state: 'REFUSED', refusedCode: 'RC_TOKEN_400' });
      expect((await db.query(`SELECT "refusedAt" FROM rc_settings WHERE id = 1`))[0].refusedAt).toBeNull();
    });

    it('reads and looks up with no main company account at all, as production has', async () => {
      const id = await on(), { reads: alone } = deployed(deployedConfig());
      await alone.tick(daytime()); expect(await held(id)).toEqual(['11', '12']);
      const found = await setup('(555) 010-0156', 'lee@example.test'), lost = await setup('(555) 010-0199', 'lee@example.test');
      expect(await alone.forChecklist(itUser, 'setup', found.id)).toMatchObject({ on: true, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'ENABLED' } } });
      expect(await alone.forChecklist(itUser, 'setup', lost.id)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT', lines: {} });
    });

    it('with no main company account, someone whose email one MC’s read has is looked up there, and Use these offers their number', async () => {
      apps[LAKE].users.push({ id: 13, email: 'pat@example.test', numbers: ['+15550100158'] });
      apps[RIDGE].users = [{ id: 31, email: 'robin@ridgeline.example.test', numbers: ['+15550100171'] }];
      const lake = await on(), ridge = await on({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) }), { reads: alone } = deployed(deployedConfig());
      await connections.read(admin, lake); await connections.read(admin, ridge);
      const at = (id: string) => alone.forChecklist(itUser, 'setup', id);
      const blank = await setup(null, 'pat@example.test', 'PENDING'), other = await setup('(555) 010-0199', 'pat@example.test');
      expect(await at(blank.id)).toMatchObject({ byHand: false, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'ENABLED', byEmail: true, fill: { number: expect.stringMatching(/5550100158$/) } } } });
      expect(await at(other.id)).toMatchObject({ byHand: false, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'NOT_FOUND' } } });
      // The main company's account, where there is one, is still the one looked in for its own domain.
      expect((await line(other.id)).mcName).toBeNull();
      // Two MCs' reads have the email: nobody knows which is theirs.
      await db.query(`INSERT INTO rc_directory_users (id, name, email, status, type, "readAt", "connectionId") VALUES ('32', 'Pat', 'pat@example.test', 'Enabled', 'User', now(), $1)`, [ridge]);
      expect(await at(blank.id)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT', mcName: null, lines: {} });
    });

    it('one server reads an MC at a time', async () => {
      const id = await on(); await db.query(`UPDATE rc_connections SET "readingUntil" = now() + interval '1 minute' WHERE id = $1`, [id]); asked.length = 0;
      expect(await connections.read(admin, id)).toMatchObject({ read: false, reading: true });
      expect(asked).toEqual([]);
    });

    it('a new JWT of the same account keeps the read and its marks; another account empties them once its test finds it', async () => {
      const id = await on(); await connections.read(admin, id); await mark(id);
      await connections.replaceCredentials(admin, id, { version: 2, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' });
      expect((await connections.test(admin, id)).passed).toBe(true);
      expect([await held(id), await marked(id)]).toEqual([['11', '12'], 1]);
      await connections.replaceCredentials(admin, id, { version: 3, clientId: LAKE, jwt: jwtFor(LAKE), code: '123456' });
      apps[LAKE].account = '4004';
      expect((await connections.test(admin, id)).passed).toBe(true);
      expect([await held(id), await marked(id)]).toEqual([[], 0]);
      expect(await stored(id)).toMatchObject({ accountId: '4004', copyAccountId: null, lastGoodReadAt: null, checksOn: true });
    });

    it('an MC found to be the main company’s account loses its read, its marks and its checks', async () => {
      const id = await on(); await connections.read(admin, id); await mark(id);
      apps[MAIN].account = '2002'; await main.test(admin);
      expect([await held(id), await marked(id)]).toEqual([[], 0]);
      expect(await stored(id)).toMatchObject({ checksOn: false, testPassedAt: null, version: 3 });
    });

    it('looks a number up in the account that has it, and names the MC', async () => {
      const id = await on(); await connections.read(admin, id);
      const { id: checklist } = await setup('(555) 010-0156', 'alex@example.test');
      expect(await line(checklist)).toMatchObject({ on: true, byHand: false, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'ENABLED', extension: '101' } } });
      // Check now asks that MC's RingCentral, not the main company's.
      asked.length = 0;
      expect(await line(checklist, true)).toMatchObject({ reachable: true, lines: { RINGCENTRAL: { state: 'ENABLED', extension: '101' } } });
      expect(new Set(asked.map(one => one.client))).toEqual(new Set([LAKE]));
    });

    it('a number no account has is looked for in the one their work account or email names, else checked by hand', async () => {
      const id = await on(); await connections.read(admin, id);
      // An email at another company's domain nobody connected: nobody knows whose account it is.
      const lost = await setup('(555) 010-0199', 'lee@elsewhere.example.test');
      expect(await line(lost.id)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT', mcName: null, lines: {} });
      // Their open account at that MC holds the number.
      await db.query(`INSERT INTO member_company_accounts ("memberId","mcId","companyEmail","ringCentralNumber",status,"createdBy") VALUES ($1,$2,'other@lakeside.example.test','+1 555 010 0199','ACTIVE',$3)`, [lost.memberId, lakeside, admin.id]);
      expect(await line(lost.id)).toMatchObject({ byHand: false, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'NOT_FOUND' } } });
      // An account about another number and email says nothing about this one; the Google domain does.
      const byDomain = await setup('(555) 010-0198', 'jo@lakeside.example.test');
      await db.query(`INSERT INTO member_company_accounts ("memberId","mcId","ringCentralNumber",status,"createdBy") VALUES ($1,$2,'555-010-0111','ACTIVE',$3)`, [byDomain.memberId, ridgeline, admin.id]);
      expect(await line(byDomain.id)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT' });
      await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext") VALUES ('lakeside.example.test', $1, 'reader@lakeside.example.test', 'x')`, [lakeside]);
      expect(await line(byDomain.id)).toMatchObject({ byHand: false, mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { state: 'NOT_FOUND' } } });
      // An open account that matches comes before the domain, a closed one says nothing, and neither does a removed Google connection.
      await db.query(`UPDATE member_company_accounts SET "ringCentralNumber" = '555-010-0198' WHERE "memberId" = $1`, [byDomain.memberId]);
      expect(await line(byDomain.id)).toMatchObject({ why: 'NOT_CONNECTED', mcName: 'Ridgeline Ringtest' });
      await db.query(`UPDATE member_company_accounts SET status = 'CLOSED', "closedAt" = now() WHERE "memberId" = $1`, [byDomain.memberId]);
      expect(await line(byDomain.id)).toMatchObject({ byHand: false, mcName: 'Lakeside Ringtest' });
      await db.query(`UPDATE google_connections SET "removedAt" = now(), "keyCiphertext" = NULL WHERE domain = 'lakeside.example.test'`);
      expect(await line(byDomain.id)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT' });
      await db.query(`UPDATE google_connections SET "removedAt" = NULL, "keyCiphertext" = 'x' WHERE domain = 'lakeside.example.test'`);
      // That MC's account paused, off, or gone: by hand, saying which.
      await db.query(`UPDATE rc_settings SET "checksOn" = true, "testPassedAt" = now() WHERE id = 1`);
      await db.query(`UPDATE rc_connections SET "refusedAt" = now(), "refusedCode" = 'RC_TOKEN_401' WHERE id = $1`, [id]);
      expect(await line(byDomain.id)).toMatchObject({ byHand: true, why: 'REFUSED', mcName: 'Lakeside Ringtest', refusedAt: expect.any(Date), refusedCode: 'RC_TOKEN_401', lines: {} });
      ({ version } = await stored(id)); await connections.update(admin, id, { version, checksOn: false });
      expect(await line(byDomain.id)).toMatchObject({ byHand: true, why: 'CHECKS_OFF', mcName: 'Lakeside Ringtest', refusedAt: null });
      await connections.remove(admin, id, { version: version + 1, name: 'Lakeside Ringtest' });
      expect(await line(byDomain.id)).toMatchObject({ byHand: true, why: 'NOT_CONNECTED', mcName: 'Lakeside Ringtest' });
    });

    it('a number in two accounts’ last reads is taken from the one that can be read, then the one expected to have it', async () => {
      apps[RIDGE].users = [{ id: 31, email: 'robin@ridgeline.example.test', numbers: ['+15550100156'] }];
      const lake = await on(), ridge = await on({ mcId: ridgeline, clientId: RIDGE, jwt: jwtFor(RIDGE) });
      await connections.read(admin, lake); await connections.read(admin, ridge);
      const { id, memberId } = await setup('(555) 010-0156', null);
      await db.query(`INSERT INTO member_company_accounts ("memberId","mcId","ringCentralNumber",status,"createdBy") VALUES ($1,$2,'555-010-0156','ACTIVE',$3)`, [memberId, ridgeline, admin.id]);
      expect((await line(id)).mcName).toBe('Ridgeline Ringtest');
      await db.query(`UPDATE rc_connections SET "refusedAt" = now() WHERE id = $1`, [ridge]);
      expect((await line(id)).mcName).toBe('Lakeside Ringtest');
    });

    it('offers an MC’s own number on an open setup, never the main company’s for the same user id', async () => {
      const id = await on(); await connections.read(admin, id);
      await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext") VALUES ('lakeside.example.test', $1, 'reader@lakeside.example.test', 'x')`, [lakeside]);
      await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt") VALUES ('5550100111','DirectNumber','11',now())`);
      const { id: checklist } = await setup(null, 'lee@lakeside.example.test', 'PENDING');
      expect(await line(checklist)).toMatchObject({ mcName: 'Lakeside Ringtest', lines: { RINGCENTRAL: { byEmail: true, fill: { number: expect.stringMatching(/5550100156$/), others: [] } } } });
    });

    it('staging reads only the connection’s test users, and none once the list is cleared', async () => {
      const config = { get: (key: string) => ({ RINGCENTRAL_API_BASE: base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'), DEPLOYMENT_PURPOSE: 'staging' } as Record<string, string>)[key] } as unknown as ConfigService;
      const { service, reads: staging } = deployed(config), { id } = await service.add(admin, dto({ onlyEmails: ['lee@lakeside.example.test'] }));
      await service.test(admin, id); await service.update(admin, id, { version: 1, checksOn: true });
      expect((await service.read(admin, id)).users).toBe(1); expect(await held(id)).toEqual(['11']);
      const { id: checklist } = await setup('(555) 010-0156', 'sam@lakeside.example.test');
      expect(await staging.forChecklist(itUser, 'setup', checklist)).toMatchObject({ byHand: true, why: 'NOT_LISTED', mcName: 'Lakeside Ringtest' });
      await db.query(`UPDATE rc_connections SET "onlyEmails" = '[]', "lastReadAt" = NULL WHERE id = $1`, [id]); asked.length = 0;
      expect(await service.read(admin, id)).toMatchObject({ read: false, failureCode: 'NOT_LISTED' });
      // Check now, for the person who was listed.
      const { id: theirs } = await setup('(555) 010-0156', 'lee@lakeside.example.test');
      await staging.forChecklist(itUser, 'setup', theirs, true);
      expect(asked).toEqual([]);
    });

    it('credentials this server’s key doesn’t open are said to be so, and read nothing', async () => {
      const id = await on(), other = deployed({ get: (key: string) => ({ RINGCENTRAL_API_BASE: base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64') } as Record<string, string>)[key] } as unknown as ConfigService);
      asked.length = 0;
      expect(await other.service.one(admin, id)).toMatchObject({ state: 'REFUSED', refusedCode: 'KEY_UNREADABLE' });
      await other.reads.tick(daytime()); await expect(other.service.read(admin, id)).rejects.toMatchObject({ status: 400 });
      expect(asked).toEqual([]);
    });
  });

  describe('by deployment', () => {
    /** The service as another deployment has it (validateEnvironment is tested on its own). */
    const as = (over: Record<string, string | undefined>) => {
      const values: Record<string, string | undefined> = { RINGCENTRAL_API_BASE: base, RINGCENTRAL_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'), ...over };
      const config = { get: (key: string) => values[key] } as unknown as ConfigService;
      return deployed(config).service;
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

  it('forgets which account a read came from when rolled back, and learns it again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralCopyAccount1793970000000') - 1];
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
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
