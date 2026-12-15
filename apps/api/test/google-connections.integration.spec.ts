import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { MfaService } from '../src/modules/auth/mfa.service';
import { GoogleConnectionsModule, GoogleConnectionsService } from '../src/modules/google/google-connections';
import { GoogleChecksService } from '../src/modules/google/google.service';
import { Role, type User } from '../src/modules/users/user.entity';
import { migrationNames, newestMigration, undoTo } from './migrations';

// Section 75, slice 1 (approved Dec 15, 2026): other MCs' Google connections against a local fake of Google's token
// endpoint and Directory API, in a dedicated *_test database. Fictional MCs, people, domains and keys only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const pem = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const keyFile = (account: string, id = 'abcdef123456') => JSON.stringify({ type: 'service_account', client_email: account, private_key_id: id, private_key: pem() });
integration('MC Google connections (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, connections: GoogleConnectionsService, checks: GoogleChecksService, close: () => Promise<void>;
  let tokenStatus = 200;
  const issued: string[] = [];
  let admin: User, itUser: User, lakeside: string, ridgeline: string, archived: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (url.pathname === '/token') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        return void req.on('end', () => {
          // Which service account asked: the assertion's issuer, so the test can tell the main key from an MC's.
          const assertion = new URLSearchParams(body).get('assertion') ?? '';
          issued.push((JSON.parse(Buffer.from(assertion.split('.')[1] ?? '', 'base64url').toString('utf8') || '{}') as { iss?: string }).iss ?? '');
          return tokenStatus === 200 ? send(200, { access_token: 'fake-token', expires_in: 3600 }) : send(tokenStatus, { error: 'invalid_grant' });
        });
      }
      if (url.pathname === '/admin/directory/v1/users') {
        const domain = url.searchParams.get('domain');
        return send(200, { users: [
          { id: '1', primaryEmail: `jess.moreno@${domain}`, orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-10T14:00:00.000Z' },
          { id: '2', primaryEmail: `owner@${domain}`, orgUnitPath: '/', suspended: false, archived: false, lastLoginTime: '2026-12-10T14:00:00.000Z' }] });
      }
      if (/\/groups\/[^/]+\/members$/.test(url.pathname)) return send(200, { members: [] });
      return send(404, {});
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, GOOGLE_KEYS_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
      GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: Buffer.from(keyFile('main@project.iam.gserviceaccount.example.test')).toString('base64'), GOOGLE_WORKSPACE_DOMAIN: 'example.test',
      GOOGLE_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    // The administrator's authenticator code: MfaService is tested on its own; here "123456" is the right code.
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), GoogleConnectionsModule] })
      .overrideProvider(MfaService).useValue({ checkManageCode: async (_user: User, code: string) => { if (code !== '123456') throw new UnauthorizedException('Invalid verification code'); } }).compile();
    const app = module.createNestApplication(); await app.init();
    connections = app.get(GoogleConnectionsService); checks = app.get(GoogleChecksService);
    close = async () => { await app.close(); };
    await db.query(`DELETE FROM google_directory_users; DELETE FROM google_known; DELETE FROM google_connections`);
    const person = async (email: string, role: Role) => ({ id: (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email.replace('@', `.${randomBytes(3).toString('hex')}@`), role]))[0].id as string, role }) as User;
    admin = await person('connections.admin@example.test', Role.SYSTEM_ADMIN); itUser = await person('connections.it@example.test', Role.IT_SPECIALIST);
    const mc = async (name: string, archivedAt: string | null = null) => (await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ($1::varchar, lower($1::varchar), $2::timestamptz) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = EXCLUDED."archivedAt" RETURNING id`, [name, archivedAt]))[0].id as string;
    lakeside = await mc('Lakeside Connections Test'); ridgeline = await mc('Ridgeline Connections Test'); archived = await mc('Old Harbor Connections Test', '2026-01-01');
  }, 60_000);
  afterAll(async () => { await db?.query(`DELETE FROM google_directory_users; DELETE FROM google_known; DELETE FROM google_connections`); await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); });

  const add = (over: Record<string, unknown> = {}) => connections.add(admin, { mcId: lakeside, domain: 'lakeside.example.test', key: keyFile('ugem@lakeside-ws.iam.gserviceaccount.example.test'), code: '123456', ...over });

  it('lets only administrators see or change connections', async () => {
    await expect(connections.list(itUser)).rejects.toMatchObject({ status: 404 });
    await expect(connections.list({ ...admin, emergency: true } as User)).rejects.toMatchObject({ status: 404 });
    await expect(connections.add(itUser, { mcId: lakeside, domain: 'lakeside.example.test', key: '{}', code: '123456' })).rejects.toMatchObject({ status: 404 });
  });

  it('refuses what the sheet refuses, before anything is kept', async () => {
    await expect(add({ domain: 'example.test' })).rejects.toMatchObject({ status: 400 });
    await expect(add({ domain: 'not a domain' })).rejects.toMatchObject({ status: 400 });
    await expect(add({ key: '{"type":"authorized_user"}' })).rejects.toMatchObject({ status: 400 });
    await expect(add({ key: `{"pad":"${'x'.repeat(9000)}"}` })).rejects.toMatchObject({ status: 413 });
    await expect(add({ key: keyFile('main@project.iam.gserviceaccount.example.test') })).rejects.toMatchObject({ status: 400 });
    await expect(add({ mcId: archived })).rejects.toMatchObject({ status: 400 });
    // A wrong code is 403 (the web would read a 401 as a session that ended), and asks again.
    await expect(add({ code: '000000' })).rejects.toMatchObject({ status: 403 });
    await expect(add({ oauthClientId: 'client-id-1234' })).rejects.toMatchObject({ status: 400 });
    expect((await db.query(`SELECT count(*)::int AS n FROM google_connections`))[0].n).toBe(0);
  });

  it('adds a connection with its key encrypted, never shown, and recorded as a security event', async () => {
    const added = await add({ oauthClientId: 'client-id-1234', oauthClientSecret: 'client-secret-5678' });
    expect(added).toMatchObject({ state: 'NOT_TESTED', domain: 'lakeside.example.test', serviceAccount: 'ugem@lakeside-ws.iam.gserviceaccount.example.test', keyId: '…123456',
      signInClient: { clientId: 'client-id-1234', secretStored: true }, parts: { checks: false, actions: false, signIn: false } });
    expect(JSON.stringify(added)).not.toMatch(/PRIVATE KEY|client-secret-5678|Ciphertext/);
    const [row] = await db.query(`SELECT "keyCiphertext", "oauthSecretCiphertext" FROM google_connections WHERE id = $1`, [added.id]);
    expect(row.keyCiphertext).toMatch(/^v1:/); expect(row.keyCiphertext).not.toContain('PRIVATE');
    expect(row.oauthSecretCiphertext).not.toContain('client-secret-5678');
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_CONNECTION_ADDED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(JSON.stringify(event.metadata)).not.toMatch(/PRIVATE|secret-5678/);
    // One connection per MC and per domain, and each with its own service account.
    await expect(add()).rejects.toMatchObject({ status: 409 });
    await expect(add({ mcId: ridgeline })).rejects.toMatchObject({ status: 409 });
    await expect(add({ mcId: ridgeline, domain: 'ridgeline.example.test' })).rejects.toMatchObject({ status: 400 });
    expect((await connections.list(admin)).mcs.map(mc => mc.id)).not.toContain(lakeside);
  });

  it('tests with the MC’s own key, and a refused key makes it Needs a new key until a new one passes', async () => {
    const [{ id }] = await db.query(`SELECT id FROM google_connections WHERE "removedAt" IS NULL`);
    issued.length = 0;
    const passed = await connections.test(admin, id);
    expect(passed.steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 2, inUnits: 1 }]);
    expect(issued).toEqual(['ugem@lakeside-ws.iam.gserviceaccount.example.test']);
    expect((await connections.one(admin, id)).state).toBe('CONNECTED');
    tokenStatus = 400;
    const refused = await connections.test(admin, id);
    expect(refused.steps[0]).toMatchObject({ key: 'SIGN_IN', ok: false, code: 'TOKEN_HTTP_400' });
    const needs = await connections.one(admin, id);
    expect(needs).toMatchObject({ state: 'NEEDS_KEY', keyRefusedCode: 'TOKEN_HTTP_400' });
    tokenStatus = 200;
    await expect(connections.replaceKey(admin, id, { version: needs.version - 1, key: keyFile('ugem@lakeside-ws.iam.gserviceaccount.example.test', 'newkey000001'), code: '123456' })).rejects.toMatchObject({ status: 409 });
    const replaced = await connections.replaceKey(admin, id, { version: needs.version, key: keyFile('ugem@lakeside-ws.iam.gserviceaccount.example.test', 'newkey000001'), code: '123456' });
    expect(replaced).toMatchObject({ state: 'NOT_TESTED', keyId: '…000001' });
    await connections.test(admin, id);
    expect((await connections.one(admin, id)).state).toBe('CONNECTED');
  });

  it('keeps the main read to its own rows, and removing deletes the MC’s secrets and readings but keeps the row', async () => {
    const [{ id, version }] = await db.query(`SELECT id, version FROM google_connections WHERE "removedAt" IS NULL`);
    await db.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "readAt", "connectionId") VALUES ('mc-1', 'jess.moreno@lakeside.example.test', '{}', '/Dispatch', false, false, now() - interval '1 day', $1)`, [id]);
    await db.query(`UPDATE google_settings SET "checksOn" = true WHERE id = 1`);
    await checks.readNow(admin);
    expect((await db.query(`SELECT count(*)::int AS n FROM google_directory_users WHERE "connectionId" = $1`, [id]))[0].n).toBe(1);
    await expect(connections.remove(admin, id, { version, domain: 'wrong.example.test' })).rejects.toMatchObject({ status: 400 });
    const removed = await connections.remove(admin, id, { version, domain: 'Lakeside.example.test' });
    expect(removed).toMatchObject({ removed: true, readings: 1 });
    const [row] = await db.query(`SELECT "keyCiphertext", "oauthSecretCiphertext", "removedAt" FROM google_connections WHERE id = $1`, [id]);
    expect(row).toMatchObject({ keyCiphertext: null, oauthSecretCiphertext: null }); expect(row.removedAt).not.toBeNull();
    expect((await connections.list(admin)).connections).toHaveLength(0);
    await expect(connections.test(admin, id)).rejects.toMatchObject({ status: 404 });
    // The domain and MC can be connected again, starting untested.
    expect((await add()).state).toBe('NOT_TESTED');
    await db.query(`UPDATE google_settings SET "checksOn" = false WHERE id = 1`);
  });

  it('rolls back only while no connection exists', async () => {
    const before = newestMigration(db), names = migrationNames(db), previous = names[names.indexOf('GoogleMcConnections1793720000000') - 1];
    await expect(undoTo(db, previous)).rejects.toThrow(/MC Google connection exists/);
    await db.query(`DELETE FROM google_connections`);
    await undoTo(db, previous);
    await db.runMigrations();
    expect(newestMigration(db)).toBe(before);
  });
});
