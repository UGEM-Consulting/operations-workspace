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
import { GoogleActionsService } from '../src/modules/google/google-actions';
import { SystemHealthService } from '../src/modules/health/system-health';
import { GoogleSources } from '../src/modules/google/google-sources';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import type { INestApplication } from '@nestjs/common';
import { Role, type User } from '../src/modules/users/user.entity';
import { migrationNames, newestMigration, undoTo } from './migrations';
import { contract, count, expectOneOfTwoWins, expectRefusalSpendsNothing, expectStaleVersion, viaService } from './contracts';

// Section 75, slice 1 (approved Dec 15, 2026): other MCs' Google connections against a local fake of Google's token
// endpoint and Directory API, in a dedicated *_test database. Fictional MCs, people, domains and keys only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const pem = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const keyFile = (account: string, id = 'abcdef123456') => JSON.stringify({ type: 'service_account', client_email: account, private_key_id: id, private_key: pem() });
integration('MC Google connections (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, connections: GoogleConnectionsService, checks: GoogleChecksService, close: () => Promise<void>;
  let tokenStatus = 200, connectionsApp: INestApplication;
  const issued: string[] = [], writes: string[] = [];
  // Every authenticator code the services checked (each check spends one), for the refusal contracts.
  const codesChecked: string[] = [];
  // Slice 3: what the fake Google lists for a domain (fixed), the users the actions made, and whether the change role refuses.
  type FakeUser = { id: string; primaryEmail: string; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginTime: string };
  const created: FakeUser[] = [];
  let refuseChange = false;
  // Section 83 slice 2: Lakeside's own Dispatch group in the fake Cloud Identity (email → role), its service account a Manager.
  const LAKESIDE_SA = 'ugem@lakeside-ws.iam.gserviceaccount.example.test';
  const mcGroup = new Map<string, string>([[LAKESIDE_SA, 'MANAGER']]);
  const fixed = new Map<string, FakeUser[]>();
  const listed = (domain: string) => { if (!fixed.has(domain)) fixed.set(domain, [
    { id: `${domain}-1`, primaryEmail: `jess.moreno@${domain}`, orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-10T14:00:00.000Z' },
    { id: `${domain}-2`, primaryEmail: `owner@${domain}`, orgUnitPath: '/', suspended: false, archived: false, lastLoginTime: '2026-12-10T14:00:00.000Z' }]); return fixed.get(domain)!; };
  let admin: User, itUser: User, lakeside: string, ridgeline: string, archived: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        if (url.pathname === '/token') {
          // Which service account asked: the assertion's issuer, so the test can tell the main key from an MC's.
          const assertion = new URLSearchParams(body).get('assertion') ?? '';
          issued.push((JSON.parse(Buffer.from(assertion.split('.')[1] ?? '', 'base64url').toString('utf8') || '{}') as { iss?: string }).iss ?? '');
          return tokenStatus === 200 ? send(200, { access_token: 'fake-token', expires_in: 3600 }) : send(tokenStatus, { error: 'invalid_grant' });
        }
        // Slice 3: the change role (refuseChange makes it refuse) and the writes the actions make.
        if (req.method !== 'GET') writes.push(`${req.method} ${url.pathname}`);
        if (url.pathname === '/admin/directory/v1/users' && req.method === 'POST') {
          const input = JSON.parse(body) as { primaryEmail: string; orgUnitPath: string };
          created.push({ id: `made-${created.length + 1}`, primaryEmail: input.primaryEmail.toLowerCase(), orgUnitPath: input.orgUnitPath, suspended: false, archived: false, lastLoginTime: '1970-01-01T00:00:00.000Z' });
          return send(200, { id: `made-${created.length}` });
        }
        if (url.pathname === '/admin/directory/v1/users') {
          const domain = url.searchParams.get('domain'), wanted = url.searchParams.get('query')?.replace(/^email:/, '');
          const users = [...listed(domain ?? ''), ...created.filter(user => user.primaryEmail.endsWith(`@${domain}`))];
          return send(200, { users: wanted ? users.filter(user => user.primaryEmail === wanted) : users });
        }
        if (/\/users\/[^/]+\/asps$/.test(url.pathname)) return refuseChange ? send(403, { error: { errors: [{ reason: 'forbidden' }] } }) : send(200, { items: [] });
        const one = url.pathname.match(/^\/admin\/directory\/v1\/users\/([^/]+)$/);
        if (one) {
          const email = decodeURIComponent(one[1]).toLowerCase();
          const found = [...listed(email.split('@')[1] ?? ''), ...created].find(user => user.primaryEmail === email);
          if (req.method === 'PUT') return refuseChange ? send(403, { error: { errors: [{ reason: 'forbidden' }] } }) : found ? (Object.assign(found, JSON.parse(body || '{}')), send(200, { id: found.id })) : send(404, {});
          return found ? send(200, found) : send(404, {});
        }
        // Section 83 slice 2: Lakeside's Dispatch group, read through the Directory and changed through Cloud Identity.
        const lakesideGroup = url.pathname.match(/^\/admin\/directory\/v1\/groups\/dispatch%40lakeside\.example\.test\/(members|hasMember\/(.+))$/i);
        if (lakesideGroup?.[2]) return send(200, { isMember: mcGroup.has(decodeURIComponent(lakesideGroup[2]).toLowerCase()) });
        // The service account itself isn't listed (as the other tests' fakes), so slice 2's read of this group finds no one.
        if (lakesideGroup) return send(200, { members: [...mcGroup.keys()].filter(email => email !== LAKESIDE_SA).map(email => ({ email, type: 'USER' })) });
        if (/\/groups\/[^/]+\/members$/.test(url.pathname)) return send(200, { members: [] });
        if (url.pathname === '/v1/groups:lookup') return url.searchParams.get('groupKey.id') === 'dispatch@lakeside.example.test' ? send(200, { name: 'groups/lk' }) : send(404, {});
        if (url.pathname === '/v1/groups/lk/memberships:lookup') { const id = url.searchParams.get('memberKey.id') ?? ''; return mcGroup.has(id) ? send(200, { name: `groups/lk/memberships/${Buffer.from(id).toString('hex')}` }) : send(404, {}); }
        // Only a Manager (or Owner) may change members, as in Google.
        const managing = ['MANAGER', 'OWNER'].includes(mcGroup.get(LAKESIDE_SA) ?? '');
        if (url.pathname.startsWith('/v1/groups/lk/memberships') && req.method !== 'GET' && !managing) return send(403, { error: { code: 403, status: 'PERMISSION_DENIED' } });
        if (url.pathname === '/v1/groups/lk/memberships' && req.method === 'POST') { mcGroup.set((JSON.parse(body) as { preferredMemberKey: { id: string } }).preferredMemberKey.id, 'MEMBER'); return send(200, { done: true, response: {} }); }
        const lkMembership = url.pathname.match(/^\/v1\/groups\/lk\/memberships\/([0-9a-f]+)$/);
        if (lkMembership) {
          const id = Buffer.from(lkMembership[1], 'hex').toString();
          if (!mcGroup.has(id)) return send(404, {});
          if (req.method === 'DELETE') { mcGroup.delete(id); return send(200, { done: true, response: {} }); }
          return send(200, { name: url.pathname.slice(4), roles: mcGroup.get(id) === 'MEMBER' ? [{ name: 'MEMBER' }] : [{ name: 'MEMBER' }, { name: mcGroup.get(id) }] });
        }
        return send(404, {});
      });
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
      .overrideProvider(MfaService).useValue({ checkManageCode: async (_user: User, code: string) => { codesChecked.push(code); if (code !== '123456') throw new UnauthorizedException('Invalid verification code'); } }).compile();
    const app = module.createNestApplication(); await app.init(); connectionsApp = app;
    connections = app.get(GoogleConnectionsService); checks = app.get(GoogleChecksService);
    close = async () => { await app.close(); };
    await db.query(`DELETE FROM google_directory_users; DELETE FROM google_known; DELETE FROM google_connections`);
    const person = async (email: string, role: Role) => ({ id: (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email.replace('@', `.${randomBytes(3).toString('hex')}@`), role]))[0].id as string, role }) as User;
    admin = await person('connections.admin@example.test', Role.SYSTEM_ADMIN); itUser = await person('connections.it@example.test', Role.IT_SPECIALIST);
    const mc = async (name: string, archivedAt: string | null = null) => (await db.query(`INSERT INTO mcs (name, "nameKey", "archivedAt") VALUES ($1::varchar, lower($1::varchar), $2::timestamptz) ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = EXCLUDED."archivedAt" RETURNING id`, [name, archivedAt]))[0].id as string;
    lakeside = await mc('Lakeside Connections Test'); ridgeline = await mc('Ridgeline Connections Test'); archived = await mc('Old Harbor Connections Test', '2026-01-01');
  }, 60_000);
  // The main company's Dispatch group Manager test too: left passed, it stops GoogleGroupManage's rollback in later suites.
  afterAll(async () => { await db?.query(`DELETE FROM google_directory_users; DELETE FROM google_known; DELETE FROM google_connections; UPDATE google_settings SET "groupManagePassedAt" = NULL WHERE id = 1`); await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); });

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
    // Slice 3: the change role is checked on the one user in its units, changing nothing (an empty update).
    expect(passed.steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 2, inUnits: 1 }, { key: 'CHANGE_ROLE', ok: true }]);
    expect(issued.every(account => account === 'ugem@lakeside-ws.iam.gserviceaccount.example.test')).toBe(true);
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

  it('slice 2: reads an MC’s own Google into its own rows, compares it apart, and stops when Google refuses the key', async () => {
    const [{ id }] = await db.query(`SELECT id FROM google_connections WHERE "removedAt" IS NULL`);
    const version = async () => (await connections.one(admin, id)).version;
    // The checks start once a test passes; the group must be at the MC's own domain.
    await expect(connections.update(admin, id, { version: await version(), checksOn: true })).rejects.toMatchObject({ status: 409 });
    await connections.test(admin, id);
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'dispatch@example.test' })).rejects.toMatchObject({ status: 400 });
    await expect(connections.update(itUser, id, { version: await version(), checksOn: true })).rejects.toMatchObject({ status: 404 });
    const on = await connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'Dispatch@Lakeside.example.test' });
    expect(on).toMatchObject({ parts: { checks: true }, checks: { dispatchGroup: 'dispatch@lakeside.example.test' } });
    const [changed] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_CONNECTION_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(changed.metadata).toMatchObject({ fields: ['checksOn', 'dispatchGroup'] }); expect(JSON.stringify(changed.metadata)).not.toContain('dispatch@');

    // A main company row stays as it is: an MC's read replaces only its own rows.
    await db.query(`INSERT INTO google_directory_users ("googleId", "primaryEmail", aliases, "orgUnitPath", suspended, archived, "readAt") VALUES ('main-1', 'kept.main@example.test', '{}', '/Dispatch', false, false, now())`);
    issued.length = 0;
    expect(await checks.readNow(itUser, id)).toMatchObject({ read: true, users: 2, members: 0 });
    expect(issued.every(account => account === 'ugem@lakeside-ws.iam.gserviceaccount.example.test')).toBe(true);
    expect((await db.query(`SELECT "primaryEmail" FROM google_directory_users WHERE "connectionId" = $1 ORDER BY 1`, [id])).map((row: { primaryEmail: string }) => row.primaryEmail))
      .toEqual(['jess.moreno@lakeside.example.test', 'owner@lakeside.example.test']);
    expect((await db.query(`SELECT count(*)::int AS n FROM google_directory_users WHERE "connectionId" IS NULL AND "primaryEmail" = 'kept.main@example.test'`))[0].n).toBe(1);
    expect((await connections.one(admin, id)).checks).toMatchObject({ users: 2, failureCode: null });
    // System health shows a Dispatch group Google can't find as failing on the MC's own line, and working once it is read.
    const health = new SystemHealthService(db, { get: () => undefined } as never, {} as never, {} as never, {} as never, {} as never, connectionsApp.get(GoogleSources), new RingCentralAccounts(db, {} as never, { get: () => undefined } as never));
    const line = async () => { const job = (await health.overview()).jobs.find(item => (item as { domain?: string }).domain === 'lakeside.example.test') as unknown as { failureCode: string | null; lastOkAt: Date; lastFailedAt: Date | null };
      return { failureCode: job.failureCode, failing: !!job.lastFailedAt && job.lastFailedAt > job.lastOkAt }; };
    expect(await line()).toEqual({ failureCode: null, failing: false });
    await db.query(`UPDATE google_connections SET "groupFailureCode" = 'HTTP_404' WHERE id = $1`, [id]);
    expect(await line()).toEqual({ failureCode: 'HTTP_404', failing: true });
    await db.query(`UPDATE google_connections SET "groupFailureCode" = NULL WHERE id = $1`, [id]);
    // Read Google now waits a minute after any read of that connection.
    expect(await checks.readNow(itUser, id)).toMatchObject({ read: false });

    // A checklist's person is read from the Google account for their domain; another domain is by hand.
    expect(await checks.person('JESS.MORENO@lakeside.example.test')).toMatchObject({ reachable: true, user: { primaryEmail: 'jess.moreno@lakeside.example.test' } });
    expect(await checks.person('someone@elsewhere.example.test')).toMatchObject({ reachable: false, user: null });

    // Compared with Google: the MC's account on its own, with its own counts; marks belong to the connection.
    const compared = await checks.compare(itUser);
    expect(compared.accounts).toEqual([expect.objectContaining({ key: id, connectionId: id, domain: 'lakeside.example.test', users: 2, hasGroup: true })]);
    const mine = compared.rows.filter(row => row.account === id);
    expect(mine.map(row => [row.kind, row.email])).toEqual([['NOBODY_HERE', 'jess.moreno@lakeside.example.test'], ['NOBODY_HERE', 'owner@lakeside.example.test']]);
    expect(compared.rows.some(row => row.email === 'kept.main@example.test')).toBe(false);
    await checks.markKnown(itUser, { kind: 'NOBODY_HERE', email: 'owner@lakeside.example.test', note: 'The MC owner’s own account.', account: id });
    expect((await db.query(`SELECT "connectionId" FROM google_known WHERE "valueKey" = 'owner@lakeside.example.test'`))[0].connectionId).toBe(id);
    expect((await checks.compare(itUser)).accounts![0].counts).toMatchObject({ needsLook: 1, known: 1 });

    // Google refuses the key on a read: Needs a new key, reads stop, the checks stay switched on.
    tokenStatus = 400;
    (connectionsApp.get(GoogleSources) as unknown as { clients: Map<string, unknown> }).clients.clear();
    await db.query(`UPDATE google_connections SET "lastReadAt" = now() - interval '2 hours' WHERE id = $1`, [id]);
    expect(await checks.readNow(itUser, id)).toMatchObject({ read: false, failureCode: 'TOKEN_HTTP_400' });
    expect(await connections.one(admin, id)).toMatchObject({ state: 'NEEDS_KEY', keyRefusedCode: 'TOKEN_HTTP_400', parts: { checks: true } });
    await expect(checks.readNow(itUser, id)).rejects.toMatchObject({ status: 409 });
    // Section 99: its last good read still shows, with its time and why; the buttons don't.
    const kept = await checks.compare(itUser), its = kept.rows.filter(row => row.account === id);
    expect(kept.notChecked).toEqual([expect.objectContaining({ connectionId: id, reason: 'NEEDS_KEY' })]);
    expect(kept.accounts).toEqual([expect.objectContaining({ key: id, paused: 'NEEDS_KEY', lastGoodReadAt: compared.accounts![0].lastGoodReadAt })]);
    expect(its.map(row => [row.kind, row.email])).toEqual(mine.map(row => [row.kind, row.email]));
    // A checklist read that Google refuses doesn't wait for the hourly read either (checked on a refused key above via readNow).
    // A replaced key doesn't read until its test passes; then reads resume with the switch still on.
    tokenStatus = 200;
    const replaced = await connections.replaceKey(admin, id, { version: await version(), key: keyFile('ugem@lakeside-ws.iam.gserviceaccount.example.test', 'slice2key001'), code: '123456' });
    expect(replaced).toMatchObject({ state: 'NOT_TESTED', parts: { checks: true } });
    await expect(checks.readNow(itUser, id)).rejects.toMatchObject({ status: 409 });
    expect((await checks.compare(itUser)).accounts).toEqual([expect.objectContaining({ key: id, paused: 'NOT_TESTED' })]);
    expect(await checks.person('jess.moreno@lakeside.example.test')).toMatchObject({ reachable: false });
    await connections.test(admin, id);
    await db.query(`UPDATE google_connections SET "lastReadAt" = now() - interval '2 hours' WHERE id = $1`, [id]);
    expect(await checks.readNow(itUser, id)).toMatchObject({ read: true });
    expect((await checks.compare(itUser)).accounts).toEqual([expect.objectContaining({ key: id, paused: null })]);
    // A stored key that no longer opens here: the last read stays too. Never read: nothing to show.
    const [{ cipher }] = await db.query(`SELECT "keyCiphertext" AS cipher FROM google_connections WHERE id = $1`, [id]);
    await db.query(`UPDATE google_connections SET "keyCiphertext" = 'x' WHERE id = $1`, [id]);
    expect((await checks.compare(itUser)).accounts).toEqual([expect.objectContaining({ paused: 'KEY_UNREADABLE' })]);
    const [{ good }] = await db.query(`SELECT "lastGoodReadAt" AS good FROM google_connections WHERE id = $1`, [id]);
    await db.query(`UPDATE google_connections SET "lastGoodReadAt" = NULL WHERE id = $1`, [id]); expect((await checks.compare(itUser)).accounts).toEqual([]);
    await db.query(`UPDATE google_connections SET "keyCiphertext" = $2, "lastGoodReadAt" = $3 WHERE id = $1`, [id, cipher, good]);
    // The same outside member in the main group and the MC's: each account keeps its own row.
    await db.query(`INSERT INTO google_group_members (email, "readAt") VALUES ('shared@outside.example.test', now())`);
    await db.query(`INSERT INTO google_group_members (email, "readAt", "connectionId") VALUES ('shared@outside.example.test', now(), $1)`, [id]);
    await db.query(`DELETE FROM google_group_members WHERE email = 'shared@outside.example.test' AND "connectionId" IS NULL`);
    // Turning the checks on again needs a new key that passes; turning them off is never refused.
    const off = await connections.update(admin, id, { version: await version(), checksOn: false });
    expect(off.parts).toEqual({ checks: false, actions: false, signIn: false }); expect((await checks.compare(itUser)).accounts).toEqual([]);
    await connections.test(admin, id);
    // The window before Remove counts this connection's marks only.
    await db.query(`INSERT INTO google_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('LEFT_ACTIVE','one@lakeside.example.test','x','kept',$1,$2), ('LEFT_ACTIVE','two@example.test','x','kept',$1,NULL)`, [admin.id, id]);
    const marks = Number((await db.query(`SELECT count(*)::int AS n FROM google_known WHERE "connectionId" = $1`, [id]))[0].n); expect((await connections.one(admin, id)).marks).toBe(marks);
    await db.query(`DELETE FROM google_known WHERE "connectionId" IS NULL AND "valueKey" = 'two@example.test'`);
    // Removing deletes what the reads kept and the marks.
    await connections.remove(admin, id, { version: await version(), domain: 'lakeside.example.test' });
    expect((await db.query(`SELECT "dispatchGroup", "lastReadUsers", "lastTest" FROM google_connections WHERE id = $1`, [id]))[0]).toEqual({ dispatchGroup: null, lastReadUsers: null, lastTest: null });
    expect((await db.query(`SELECT count(*)::int AS n FROM google_group_members WHERE "connectionId" = $1`, [id]))[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM google_directory_users WHERE "connectionId" = $1`, [id]))[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM google_known WHERE "connectionId" = $1`, [id]))[0].n).toBe(0);
    await db.query(`DELETE FROM google_directory_users WHERE "googleId" = 'main-1'`);
  });

  it('slice 3: an MC’s actions go through its own Google, with its own ticks, and stop when it can’t act', async () => {
    const actions = connectionsApp.get(GoogleActionsService);
    const { id } = await add();
    const version = async () => (await connections.one(admin, id)).version;
    // The change role: a refusal in the test clears it, a pass records it.
    refuseChange = true;
    expect((await connections.test(admin, id)).steps).toContainEqual({ key: 'CHANGE_ROLE', ok: false, code: 'HTTP_403' });
    expect(await connections.one(admin, id)).toMatchObject({ state: 'CONNECTED', actions: { changeRolePassedAt: null } });
    refuseChange = false;
    await connections.test(admin, id);
    expect((await connections.one(admin, id)).actions!.changeRolePassedAt).not.toBeNull();

    // Turning the actions on: checks first, then the license tick (409, before the code), then a fresh code (403).
    await expect(connections.update(admin, id, { version: await version(), checksOn: false, actionsOn: true, code: '123456' })).rejects.toMatchObject({ status: 409 });
    await connections.update(admin, id, { version: await version(), checksOn: true });
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, actionsOn: true, code: '123456' })).rejects.toMatchObject({ status: 409 });
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, actionsOn: true, licensesConfirmed: true })).rejects.toMatchObject({ status: 403 });
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, actionsOn: true, licensesConfirmed: true, code: '000000' })).rejects.toMatchObject({ status: 403 });
    expect((await connections.one(admin, id)).parts.actions).toBe(false);
    const on = await connections.update(admin, id, { version: await version(), checksOn: true, actionsOn: true, licensesConfirmed: true, code: '123456' });
    expect(on).toMatchObject({ parts: { checks: true, actions: true }, actions: { licensesConfirmedBy: 'Fictional Staff', forwardingOffConfirmedAt: null } });
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_CONNECTION_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toMatchObject({ fields: ['actionsOn', 'licensesConfirmed'], actionsOn: true, licensesConfirmed: true });
    // The main connection's own paths (Delete now, retrying a Drive transfer) keep its own switch: off here, so refused.
    await expect(actions.deleteNow(itUser, id, { confirm: 'x@example.test', withoutFiles: true })).rejects.toMatchObject({ status: 400 });
    await expect(actions.retryTransfer(itUser, id)).rejects.toMatchObject({ status: 400 });
    // A tick alone needs no code.
    expect((await connections.update(admin, id, { version: await version(), checksOn: true, forwardingOffConfirmed: true })).actions!.forwardingOffConfirmedAt).not.toBeNull();

    // A support's setup with an email at Lakeside's domain: Create in Lakeside's own Google, in its /Support.
    const [{ id: memberId }] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Robin','SliceThree','ACTIVE','SUPPORT',now()) RETURNING id`);
    const [{ id: setupId }] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile, "companyEmail") VALUES ('SUPPORT', $1, $2, $2, $3, 'robin.s3@lakeside.example.test') RETURNING id`,
      [memberId, admin.id, JSON.stringify({ preferredAmericanFirstName: 'Robin', preferredAmericanLastName: 'SliceThree', proposedDisplayName: 'Robin SliceThree', mcName: 'Lakeside', teamLead: '', jobTitle: '' })]);
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'GOOGLE_WORKSPACE')`, [setupId]);
    const check = await checks.forChecklist(itUser, 'setup', setupId);
    expect(check).toMatchObject({ account: { connectionId: id }, actions: { create: { email: 'robin.s3@lakeside.example.test', unit: '/Support' } } });
    // The GM sees the line but no buttons.
    expect((await checks.forChecklist({ ...itUser, role: Role.GENERAL_MANAGER } as User, 'setup', setupId)).actions).toBeUndefined();
    issued.length = 0; writes.length = 0;
    const made = await actions.create(itUser, setupId, { givenName: 'Robin', familyName: 'SliceThree' });
    expect(made).toMatchObject({ email: 'robin.s3@lakeside.example.test', unit: '/Support', unconfirmed: false, recorded: true });
    expect(writes).toEqual(['POST /admin/directory/v1/users']);
    expect(issued.length).toBeGreaterThan(0); expect(issued.every(account => account === 'ugem@lakeside-ws.iam.gserviceaccount.example.test')).toBe(true);
    // History names the domain and the MC; the saved reading is the MC's own row.
    const [history] = await db.query(`SELECT metadata FROM it_onboarding_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION'`, [setupId]);
    expect(history.metadata).toMatchObject({ action: 'CREATE', result: 'DONE', domain: 'lakeside.example.test', mc: 'Lakeside Connections Test' });
    expect(JSON.stringify(history.metadata)).not.toContain(made.password);
    expect((await db.query(`SELECT "connectionId" FROM google_directory_users WHERE "primaryEmail" = 'robin.s3@lakeside.example.test'`))[0].connectionId).toBe(id);
    // Without the license tick, Create waits (and is refused) for this MC.
    await connections.update(admin, id, { version: await version(), checksOn: true, licensesConfirmed: false });
    await expect(actions.create(itUser, setupId, { givenName: 'Robin', familyName: 'SliceThree' })).rejects.toMatchObject({ status: 400 });
    await connections.update(admin, id, { version: await version(), checksOn: true, licensesConfirmed: true });
    // Already in Google: Try again never makes a second account.
    await expect(actions.create(itUser, setupId, { givenName: 'Robin', familyName: 'SliceThree' })).rejects.toMatchObject({ status: 409, response: { reason: 'EXISTS' } });

    // Google refused the key, or the change role failed since: done by hand in the MC's Admin console (409), no buttons.
    await db.query(`UPDATE google_connections SET "keyRefusedAt" = now(), "keyRefusedCode" = 'TOKEN_HTTP_400' WHERE id = $1`, [id]);
    await expect(actions.create(itUser, setupId, { givenName: 'Robin', familyName: 'SliceThree' })).rejects.toMatchObject({ status: 409, response: { reason: 'BY_HAND' } });
    expect((await checks.forChecklist(itUser, 'setup', setupId)).actions).toBeUndefined();
    await db.query(`UPDATE google_connections SET "keyRefusedAt" = NULL, "keyRefusedCode" = NULL, "changeRolePassedAt" = NULL WHERE id = $1`, [id]);
    await expect(actions.create(itUser, setupId, { givenName: 'Robin', familyName: 'SliceThree' })).rejects.toMatchObject({ status: 409, response: { reason: 'BY_HAND' } });
    await connections.test(admin, id);

    // A removal at the MC's domain: Archive or Suspend there; Delete stays by hand.
    const [{ id: removalId }] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', 'DELETE', (now() AT TIME ZONE 'America/New_York')::date) RETURNING id`,
      [memberId, admin.id, JSON.stringify({ displayName: 'Robin SliceThree', position: 'SUPPORT', companyEmail: 'robin.s3@lakeside.example.test' })]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'GOOGLE_WORKSPACE')`, [removalId]);
    expect((await checks.forChecklist(itUser, 'removal', removalId, true)).actions).toEqual({ waiting: 'DELETE' });
    await expect(actions.remove(itUser, removalId, { confirm: 'robin.s3@lakeside.example.test' })).rejects.toMatchObject({ status: 409, response: { reason: 'BY_HAND' } });
    await db.query(`UPDATE it_removal_requests SET "emailAction" = 'SUSPEND' WHERE id = $1`, [removalId]);
    const closed = await actions.close(itUser, removalId, { action: 'SUSPEND' });
    expect(closed).toMatchObject({ emailDone: 'SUSPENDED' });
    expect(created.find(user => user.primaryEmail === 'robin.s3@lakeside.example.test')).toMatchObject({ suspended: true, orgUnitPath: '/Leavers' });

    // Turning the checks off turns the actions off; a new key clears the change role until it is tested again.
    expect((await connections.update(admin, id, { version: await version(), checksOn: false })).parts).toMatchObject({ checks: false, actions: false });
    const replaced = await connections.replaceKey(admin, id, { version: await version(), key: keyFile('ugem@lakeside-ws.iam.gserviceaccount.example.test', 'slice3key001'), code: '123456' });
    expect(replaced.actions!.changeRolePassedAt).toBeNull();
    for (const table of ['it_onboarding_activity', 'it_onboarding_tasks']) await db.query(`DELETE FROM ${table} WHERE "requestId" = $1`, [setupId]);
    for (const table of ['it_removal_activity', 'it_removal_tasks']) await db.query(`DELETE FROM ${table} WHERE "requestId" = $1`, [removalId]);
    await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [setupId]); await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [removalId]);
    await db.query(`DELETE FROM dispatch_members WHERE id = $1`, [memberId]);
  });

  it('slice 4: an MC’s Sign in with Google needs its own client, the checks and a fresh code', async () => {
    const [{ id }] = await db.query(`SELECT id FROM google_connections WHERE "removedAt" IS NULL`);
    const version = async () => (await connections.one(admin, id)).version;
    await connections.test(admin, id);
    await connections.update(admin, id, { version: await version(), checksOn: true });
    // No sign-in client stored yet: refused before the code.
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, signInOn: true, code: '123456' })).rejects.toMatchObject({ status: 409 });
    await connections.replaceKey(admin, id, { version: await version(), oauthClientId: 'lakeside-client-1234', oauthClientSecret: 'lakeside-secret-5678', code: '123456' });
    expect((await connections.one(admin, id)).state).toBe('CONNECTED');
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, signInOn: true })).rejects.toMatchObject({ status: 403 });
    await expect(connections.update(admin, id, { version: await version(), checksOn: true, signInOn: true, code: '000000' })).rejects.toMatchObject({ status: 403 });
    const on = await connections.update(admin, id, { version: await version(), checksOn: true, signInOn: true, code: '123456' });
    expect(on).toMatchObject({ parts: { checks: true, signIn: true }, signIn: { linked: 0 } });
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_CONNECTION_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toMatchObject({ fields: ['signInOn'], signInOn: true });
    // Turning the checks off turns sign-in off; turning it off needs no code.
    expect((await connections.update(admin, id, { version: await version(), checksOn: false })).parts).toMatchObject({ checks: false, signIn: false });
  });

  // Versions, concurrency and refusals (review log check 2; helpers in contracts.ts). An MC and domain of their own; the rollback test clears them.
  describe('contracts', () => {
    let harbor: string;
    const harborKey = (id = 'harbor000001') => keyFile('ugem@harbor-ws.iam.gserviceaccount.example.test', id);
    const addHarbor = () => viaService(() => connections.add(admin, { mcId: harbor, domain: 'harbor.example.test', key: harborKey(), code: '123456' }));
    const harborRow = () => db.query(`SELECT * FROM google_connections WHERE domain = 'harbor.example.test' AND "removedAt" IS NULL`);
    const spent = { codes: async () => codesChecked.length, connections: () => count(db, `SELECT count(*) FROM google_connections`),
      events: () => count(db, `SELECT count(*) FROM staff_security_events WHERE type LIKE 'GOOGLE_CONNECTION%'`) };
    beforeAll(async () => {
      harbor = (await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Harbor Contracts Test', 'harbor contracts test') ON CONFLICT ("nameKey") DO UPDATE SET "archivedAt" = NULL RETURNING id`))[0].id as string;
    });

    contract('MC connection: two adds of the same MC and domain at once give one connection and a 409, never 500', async () => {
      await expectOneOfTwoWins([addHarbor, addHarbor], () => count(db, `SELECT count(*) FROM google_connections WHERE "mcId" = $1 AND "removedAt" IS NULL`, [harbor]));
    });

    contract('MC connection: adding a taken MC or domain is refused before the authenticator code is spent', async () => {
      expect((await expectRefusalSpendsNothing(addHarbor, 409, spent)).body).toMatchObject({ message: 'That MC already has a Google connection: one Google account per MC.' });
      // An MC with no connection, on Harbor's domain: only the domain refuses it.
      const takenDomain = () => viaService(() => connections.add(admin, { mcId: ridgeline, domain: 'harbor.example.test', key: keyFile('ugem@ridgeline-ws.iam.gserviceaccount.example.test'), code: '123456' }));
      expect((await expectRefusalSpendsNothing(takenDomain, 409, spent)).body).toMatchObject({ message: 'That domain is already connected.' });
      // A free MC and domain with Harbor's service account: refused on the account alone.
      const sharedAccount = () => viaService(() => connections.add(admin, { mcId: ridgeline, domain: 'ridgeline.example.test', key: harborKey('harbor000004'), code: '123456' }));
      expect((await expectRefusalSpendsNothing(sharedAccount, 400, spent)).body).toMatchObject({ message: expect.stringMatching(/^Another MC’s connection uses that service account/) });
    });

    contract('MC connection: settings and Replace key from an older version are refused, change nothing and spend no code', async () => {
      const [{ id, version }] = await harborRow();
      // Another administrator's save moved it on (a save that changes nothing keeps the version).
      await db.query(`UPDATE google_connections SET version = version + 1 WHERE id = $1`, [id]);
      await expectStaleVersion(() => viaService(() => connections.update(admin, id, { version, checksOn: false, dispatchGroup: 'dispatch@harbor.example.test' })), harborRow);
      await expectStaleVersion(() => viaService(() => connections.replaceKey(admin, id, { version, key: harborKey('harbor000003'), code: '123456' })), harborRow);
      await expectRefusalSpendsNothing(() => viaService(() => connections.replaceKey(admin, id, { version, key: harborKey('harbor000003'), code: '123456' })), 409, spent);
      await expectStaleVersion(() => viaService(() => connections.remove(admin, id, { version, domain: 'harbor.example.test' })), harborRow);
      // Once removed, Replace key is refused (404) before the code too.
      await connections.remove(admin, id, { version: version + 1, domain: 'harbor.example.test' });
      await expectRefusalSpendsNothing(() => viaService(() => connections.replaceKey(admin, id, { version: version + 2, key: harborKey('harbor000005'), code: '123456' })), 404, spent);
    });
  });

  it('section 83 slice 2: an MC’s Dispatch group buttons go through its own connection, once its Manager test passed', async () => {
    const actions = connectionsApp.get(GoogleActionsService);
    const [{ id }] = await db.query(`SELECT id FROM google_connections WHERE "removedAt" IS NULL`);
    const version = async () => (await connections.one(admin, id)).version;
    await connections.test(admin, id);
    await connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'dispatch@lakeside.example.test' });
    await connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'dispatch@lakeside.example.test', actionsOn: true, licensesConfirmed: true, code: '123456' });
    // Test connection: not a Manager (a member only) fails the optional step and keeps the connection Connected.
    mcGroup.set(LAKESIDE_SA, 'MEMBER');
    const failed = await connections.test(admin, id);
    expect(failed.steps.slice(-2)).toEqual([{ key: 'READ_GROUP', ok: true, count: 0 }, { key: 'MANAGE_GROUP', ok: false, code: 'NOT_MANAGER' }]);
    expect(await connections.one(admin, id)).toMatchObject({ state: 'CONNECTED', actions: { groupManagePassedAt: null } });
    mcGroup.set(LAKESIDE_SA, 'MANAGER');
    writes.length = 0;
    expect((await connections.test(admin, id)).steps.at(-1)).toEqual({ key: 'MANAGE_GROUP', ok: true });
    // Read only: the change role's empty update is the test's only write, never one to the group.
    expect(writes.filter(write => write.split(' ')[1].startsWith('/v1/'))).toEqual([]);
    expect((await connections.one(admin, id)).actions!.groupManagePassedAt).toEqual(expect.any(Date));

    // A dispatcher's setup at Lakeside's domain: Add to Lakeside's own group, with Lakeside's key only.
    const [{ id: memberId }] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Jess','GroupSlice','ACTIVE','DISPATCHER',now()) RETURNING id`);

    // Compared with Google: Jess's recorded Lakeside email isn't in Lakeside's group. Add goes through Lakeside's key only, is
    // recorded in Jess's History with the MC, and the same email sent as the main company's row changes nothing.
    await db.query(`INSERT INTO existing_member_records ("memberId","addedBy","companyEmail") VALUES ($1, $2, 'jess.moreno@lakeside.example.test')`, [memberId, admin.id]);
    await db.query(`UPDATE google_connections SET "lastReadAt" = now() - interval '2 hours' WHERE id = $1`, [id]);
    expect(await checks.readNow(itUser, id)).toMatchObject({ read: true });
    const missing = (await checks.compare(itUser)).rows.find(row => row.email === 'jess.moreno@lakeside.example.test' && row.kind === 'GROUP_MISSING');
    expect(missing).toMatchObject({ account: id, group: 'ADD', here: { memberId } });
    // Section 99: with its key refused the row still shows, by the last read, and offers no button; pressing it changes nothing.
    await db.query(`UPDATE google_connections SET "keyRefusedAt" = now() WHERE id = $1`, [id]); writes.length = 0;
    const paused = (await checks.compare(itUser)).rows.find(row => row.email === 'jess.moreno@lakeside.example.test' && row.kind === 'GROUP_MISSING');
    expect([paused?.account, paused?.group]).toEqual([id, undefined]);
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'jess.moreno@lakeside.example.test', account: id })).rejects.toMatchObject({ status: 409 });
    expect(writes).toEqual([]);
    await db.query(`UPDATE google_connections SET "keyRefusedAt" = NULL WHERE id = $1`, [id]);
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'jess.moreno@lakeside.example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });
    expect(mcGroup.has('jess.moreno@lakeside.example.test')).toBe(false);
    writes.length = 0;
    expect(await checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'jess.moreno@lakeside.example.test', account: id })).toMatchObject({ done: 'ADDED', recorded: true });
    expect(mcGroup.get('jess.moreno@lakeside.example.test')).toBe('MEMBER');
    // Lakeside's own group (groups/lk), never the main company's.
    expect(writes).toEqual(['POST /v1/groups/lk/memberships']);
    const [compared] = await db.query(`SELECT metadata FROM dispatch_events WHERE "memberId" = $1 AND event = 'GOOGLE_ACTION'`, [memberId]);
    expect(compared.metadata).toMatchObject({ action: 'GROUP_ADD', result: 'DONE', from: 'COMPARE', group: 'dispatch@lakeside.example.test', domain: 'lakeside.example.test', mc: 'Lakeside Connections Test' });
    // A dispatcher working here whose Lakeside address is recorded only as an account at another company: in Lakeside's
    // group it shows as In group, shouldn't be, but its Remove stays by hand (that MC's group may want them).
    const [{ id: leeId }] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt") VALUES ('Lee','GroupSlice','ACTIVE','DISPATCHER',now()) RETURNING id`);
    await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail",status,"createdBy") VALUES ($1,'Lakeside','owner@lakeside.example.test','ACTIVE',$2)`, [leeId, admin.id]);
    mcGroup.set('owner@lakeside.example.test', 'MEMBER');
    await db.query(`UPDATE google_connections SET "lastReadAt" = now() - interval '2 hours' WHERE id = $1`, [id]);
    await checks.readNow(itUser, id);
    const kept = (await checks.compare(itUser)).rows.find(row => row.email === 'owner@lakeside.example.test' && row.kind === 'GROUP_EXTRA');
    expect(kept).toMatchObject({ account: id, here: { memberId: leeId } });
    expect(kept?.group).toBeUndefined();
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_EXTRA', email: 'owner@lakeside.example.test', account: id })).rejects.toMatchObject({ status: 409 });
    expect(mcGroup.get('owner@lakeside.example.test')).toBe('MEMBER');
    mcGroup.delete('owner@lakeside.example.test');
    await db.query(`DELETE FROM member_company_accounts WHERE "memberId" = $1`, [leeId]); await db.query(`DELETE FROM dispatch_members WHERE id = $1`, [leeId]);

    // Back out of the group by hand, and the record gone, for the checklist's Add below.
    mcGroup.delete('jess.moreno@lakeside.example.test');
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" = $1`, [memberId]);
    await db.query(`DELETE FROM dispatch_events WHERE "memberId" = $1`, [memberId]);
    const [{ id: setupId }] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile, "companyEmail") VALUES ('REHIRE', $1, $2, $2, $3, 'jess.moreno@lakeside.example.test') RETURNING id`,
      [memberId, admin.id, JSON.stringify({ preferredAmericanFirstName: 'Jess', preferredAmericanLastName: 'Moreno', proposedDisplayName: 'Jess Moreno', mcName: 'Lakeside', teamLead: '', jobTitle: '' })]);
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [setupId]);
    expect((await checks.forChecklist(itUser, 'setup', setupId, true)).actions?.group).toEqual({ email: 'jess.moreno@lakeside.example.test', group: 'dispatch@lakeside.example.test', action: 'ADD', back: true });
    writes.length = 0;
    expect(await actions.group(itUser, 'setup', setupId, { action: 'ADD' })).toMatchObject({ done: 'ADDED', already: false, recorded: true });
    expect(mcGroup.get('jess.moreno@lakeside.example.test')).toBe('MEMBER');
    // Through Lakeside's own group (groups/lk) only, never the main company's.
    expect(writes).toEqual(['POST /v1/groups/lk/memberships']);
    const [history] = await db.query(`SELECT metadata FROM it_onboarding_activity WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION'`, [setupId]);
    expect(history.metadata).toMatchObject({ action: 'GROUP_ADD', result: 'DONE', group: 'dispatch@lakeside.example.test', domain: 'lakeside.example.test', mc: 'Lakeside Connections Test' });

    // Google refuses (no longer a Manager): nothing changed, and that MC's pass is cleared, never the main company's.
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = now() WHERE id = 1`);
    const [{ id: removalId }] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', 'SUSPEND', (now() AT TIME ZONE 'America/New_York')::date) RETURNING id`,
      [memberId, admin.id, JSON.stringify({ displayName: 'Jess Moreno', position: 'DISPATCHER', companyEmail: 'jess.moreno@lakeside.example.test' })]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [removalId]);
    mcGroup.set(LAKESIDE_SA, 'MEMBER');
    await expect(actions.group(itUser, 'removal', removalId, { action: 'REMOVE' })).rejects.toMatchObject({ status: 409, response: { reason: 'GROUP_NOT_MANAGER' } });
    expect(mcGroup.get('jess.moreno@lakeside.example.test')).toBe('MEMBER');
    expect((await connections.one(admin, id)).actions!.groupManagePassedAt).toBeNull();
    expect((await db.query(`SELECT "groupManagePassedAt" FROM google_settings WHERE id = 1`))[0].groupManagePassedAt).not.toBeNull();
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = NULL WHERE id = 1`);
    mcGroup.set(LAKESIDE_SA, 'MANAGER');
    await connections.test(admin, id);
    expect(await actions.group(itUser, 'removal', removalId, { action: 'REMOVE' })).toMatchObject({ done: 'REMOVED' });
    expect(mcGroup.has('jess.moreno@lakeside.example.test')).toBe(false);

    // A new Dispatch group, or a new key, clears the pass until it is tested again.
    await connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'dispatchers@lakeside.example.test' });
    expect((await connections.one(admin, id)).actions!.groupManagePassedAt).toBeNull();
    await connections.update(admin, id, { version: await version(), checksOn: true, dispatchGroup: 'dispatch@lakeside.example.test' });
    await connections.test(admin, id);
    const replaced = await connections.replaceKey(admin, id, { version: await version(), key: keyFile(LAKESIDE_SA, 'slice83key01'), code: '123456' });
    expect(replaced.actions!.groupManagePassedAt).toBeNull();
    for (const table of ['it_onboarding_activity', 'it_onboarding_tasks']) await db.query(`DELETE FROM ${table} WHERE "requestId" = $1`, [setupId]);
    for (const table of ['it_removal_activity', 'it_removal_tasks']) await db.query(`DELETE FROM ${table} WHERE "requestId" = $1`, [removalId]);
    await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [setupId]); await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [removalId]);
    await db.query(`DELETE FROM dispatch_members WHERE id = $1`, [memberId]);
  });

  it('rolls back only while no connection exists', async () => {
    const before = newestMigration(db), names = migrationNames(db), previous = names[names.indexOf('GoogleMcConnections1793720000000') - 1];
    await expect(undoTo(db, previous)).rejects.toThrow(/Refusing to roll back/);
    await db.query(`DELETE FROM google_connections`);
    // Slice 3's own rollback refuses once an MC's actions were set up (here: a tick kept on a removed connection's history row).
    await db.query(`INSERT INTO google_connections (domain, "mcId", "serviceAccount", "keyCiphertext", "removedAt", "licensesConfirmedAt") VALUES ('history.example.test', $1, 'old@history.example.test', NULL, now(), now())`, [lakeside]);
    await expect(undoTo(db, names[names.indexOf('GoogleMcActions1793750000000') - 1])).rejects.toThrow(/actions were set up/);
    await db.query(`DELETE FROM google_connections`);
    await undoTo(db, previous);
    await db.runMigrations();
    expect(newestMigration(db)).toBe(before);
  });
});
