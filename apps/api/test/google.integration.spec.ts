import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { GoogleModule } from '../src/modules/google/google.module';
import { GoogleChecksService } from '../src/modules/google/google.service';
import { AccountsRegisterService } from '../src/modules/it/accounts-register';
import { Role, type User } from '../src/modules/users/user.entity';
import { latestApplied, newestMigration, undoTo } from './migrations';

// Section 71 part 2 (read-only Google checks, approved to build Dec 10, 2026) against a local fake of Google's token
// endpoint and Directory API, in a dedicated *_test database. Fictional people and emails only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
interface FakeUser { id: string; primaryEmail: string; aliases?: string[]; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginTime: string; isEnrolledIn2Sv?: boolean }
integration('Google Workspace read-only checks (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, checks: GoogleChecksService, register: AccountsRegisterService, close: () => Promise<void>;
  const asked: string[] = [];
  let failing = false, tokenBroken = false, rejectOnce = false, tokens = 0;
  /** In the Dispatch group through a group inside it, not directly. */
  const nested = new Set<string>();
  let groupName = 'dispatch.google@example.test';
  let beforeMembers: (() => Promise<unknown>) | null = null;
  const directory: FakeUser[] = [];
  const group = new Set<string>();
  const person = (id: string, email: string, extra: Partial<FakeUser> = {}): FakeUser => ({ id, primaryEmail: email, orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-08T14:00:00.000Z', ...extra });
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User, manager = { id: '', role: Role.DISPATCHER_MANAGER } as User;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      asked.push(`${req.method} ${url.pathname}${url.search}`);
      const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      // A token request cut off before any answer (as a network failure or timeout would be).
      if (url.pathname === '/token') { tokens++; return tokenBroken ? void req.socket.destroy() : send(200, { access_token: 'fake-token', expires_in: 3600 }); }
      // A token Google rejects once (revoked): the client gets a new one and tries again.
      if (rejectOnce) { rejectOnce = false; return send(401, {}); }
      if (failing) return send(503, { error: 'unavailable' });
      if (req.headers.authorization !== 'Bearer fake-token') return send(401, {});
      // Two pages of users, to check paging.
      if (url.pathname === '/admin/directory/v1/users') {
        const start = url.searchParams.get('pageToken') === 'page2' ? 2 : 0;
        return send(200, { users: directory.slice(start, start === 0 ? 2 : undefined), ...(start === 0 && directory.length > 2 ? { nextPageToken: 'page2' } : {}) });
      }
      const one = url.pathname.match(/^\/admin\/directory\/v1\/users\/(.+)$/);
      if (one) {
        const email = decodeURIComponent(one[1]).toLowerCase();
        const found = directory.find(user => user.primaryEmail === email || user.aliases?.includes(email));
        return found ? send(200, found) : send(404, { error: { message: `no ${email}` } });
      }
      // hasMember counts members of groups inside it; a group that doesn't exist answers 404.
      const has = url.pathname.match(/^\/admin\/directory\/v1\/groups\/([^/]+)\/hasMember\/(.+)$/);
      if (has) return decodeURIComponent(has[1]) !== groupName ? send(404, {}) : send(200, { isMember: group.has(decodeURIComponent(has[2]).toLowerCase()) || nested.has(decodeURIComponent(has[2]).toLowerCase()) });
      const direct = url.pathname.match(/^\/admin\/directory\/v1\/groups\/[^/]+\/members\/(.+)$/);
      if (direct) { const email = decodeURIComponent(direct[1]).toLowerCase(); return group.has(email) ? send(200, { email, type: 'USER' }) : send(404, {}); }
      const listed = url.pathname.match(/^\/admin\/directory\/v1\/groups\/([^/]+)\/members$/);
      if (listed && decodeURIComponent(listed[1]) !== groupName) return send(404, {});
      if (listed) {
        const hook = beforeMembers; beforeMembers = null;
        return void (hook ? hook() : Promise.resolve()).then(() => send(200, { members: [...group].map(email => ({ email, type: 'USER' })) }));
      }
      // Section 83 slice 2: Cloud Identity's group calls (served on the same host), with the service account a Manager.
      if (url.pathname === '/v1/groups:lookup') return url.searchParams.get('groupKey.id') === groupName ? send(200, { name: 'groups/g1' }) : send(404, {});
      if (url.pathname === '/v1/groups/g1/memberships:lookup') {
        const id = url.searchParams.get('memberKey.id') ?? '';
        return group.has(id) || id === 'reader@project.iam.gserviceaccount.example.test' ? send(200, { name: `groups/g1/memberships/${Buffer.from(id).toString('hex')}` }) : send(404, {});
      }
      if (url.pathname === '/v1/groups/g1/memberships' && req.method === 'POST') {
        let body = ''; req.on('data', chunk => { body += chunk; });
        return void req.on('end', () => { group.add((JSON.parse(body) as { preferredMemberKey: { id: string } }).preferredMemberKey.id); send(200, { done: true, response: {} }); });
      }
      const membership = url.pathname.match(/^\/v1\/groups\/g1\/memberships\/([0-9a-f]+)$/);
      if (membership) {
        const id = Buffer.from(membership[1], 'hex').toString();
        if (req.method === 'DELETE') { group.delete(id); return send(200, { done: true, response: {} }); }
        return send(200, { name: url.pathname.slice(4), roles: id === 'reader@project.iam.gserviceaccount.example.test' ? [{ name: 'MEMBER' }, { name: 'MANAGER' }] : [{ name: 'MEMBER' }] });
      }
      return send(404, {});
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const key = Buffer.from(JSON.stringify({ type: 'service_account', client_email: 'reader@project.iam.gserviceaccount.example.test',
      private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })).toString('base64');
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key, GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), GoogleModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    checks = app.get(GoogleChecksService); register = app.get(AccountsRegisterService);
    close = async () => { await app.close(); };
    await db.query(`TRUNCATE google_known, google_group_members, google_directory_users, google_missed, company_mailboxes`);
    await db.query(`UPDATE google_settings SET "checksOn" = false, "dispatchGroup" = NULL, version = 1, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastFailureCode" = NULL WHERE id = 1`);
    const staff = async (email: string, role: string) => {
      const [found] = await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
      if (found) { await db.query(`UPDATE users SET status = 'ACTIVE', role = $2 WHERE id = $1`, [found.id, role]); return found.id as string; }
      return (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id as string;
    };
    admin.id = await staff('google.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('google.it@example.test', 'IT_SPECIALIST');
    manager.id = await staff('google.manager@example.test', 'DISPATCHER_MANAGER');
    // A staff member who left, whose Google account is still active: flagged, never "here".
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [await staff('former.google@example.test', 'SAFETY_STAFF')]);
    // Taylor leads a team: their sign-in is their company email, which is suspended (listed once, as working here).
    await staff('taylor.google@example.test', 'TEAM_LEAD');
    // Earlier runs' fictional people (and anything a failed run left on them) go first.
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Google'`;
    await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" IN (SELECT id FROM it_onboarding_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM it_removal_tasks WHERE "requestId" IN (SELECT id FROM it_removal_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM it_leave_tasks WHERE "requestId" IN (SELECT id FROM it_leave_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_leave_requests WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM member_leaves WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Google'`);
    // People here: three working, one who left (their email still open), one at another company's domain.
    const member = async (first: string, status: string, email: string, position = 'DISPATCHER') => {
      const [row] = await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt"${status === 'LEFT' ? ',"leftAt"' : ''}) VALUES ($1,'Google',$2,$3,now() - interval '90 days'${status === 'LEFT' ? ', now() - interval \'3 days\'' : ''}) RETURNING id`, [first, status, position]);
      await db.query(`INSERT INTO existing_member_records ("memberId","addedBy","companyEmail") VALUES ($1,$2,$3)`, [row.id, manager.id, email]);
    };
    await member('Sam', 'ACTIVE', 'sam.google@example.test'); await member('Jamie', 'ACTIVE', 'jamie.foxx.google@example.test');
    await member('Alex', 'ACTIVE', 'alex.google@example.test'); await member('Casey', 'LEFT', 'casey.google@example.test');
    await member('Diego', 'ACTIVE', 'diego.google@bluebird.example.test');
    // Never "not in the Dispatch group": a support (who never gets that step) and a new hire still onboarding. A dispatcher
    // whose mailbox was suspended while they still work here is its own difference.
    await member('Riley', 'ACTIVE', 'riley.google@example.test', 'SUPPORT'); await member('Morgan', 'ONBOARDING', 'morgan.google@example.test');
    await member('Taylor', 'ACTIVE', 'taylor.google@example.test');
    directory.push(person('g1', 'sam.google@example.test', { aliases: ['sam.alias@example.test'] }), person('g2', 'alex.google@example.test', { isEnrolledIn2Sv: true }), person('g3', 'casey.google@example.test'),
      person('g4', 'old.temp.google@example.test', { orgUnitPath: '/', suspended: true, lastLoginTime: '1970-01-01T00:00:00.000Z', isEnrolledIn2Sv: false }),
      person('g5', 'google.admin@example.test', { orgUnitPath: '/IT', suspended: true }), person('g6', 'riley.google@example.test'), person('g7', 'morgan.google@example.test'),
      person('g8', 'taylor.google@example.test', { suspended: true }), person('g9', 'former.google@example.test'));
    group.add('sam.google@example.test').add('printer.google@example.test');
  }, 60000);
  // Its fictional staff are turned off afterwards, so another test file never counts them (an extra IT specialist gets IT's alerts).
  afterAll(async () => {
    // Leaves the Google checks as a fresh database has them, so another test file can still roll GoogleChecks back (it refuses
    // while the checks were turned on, the settings changed or a difference was marked as known).
    await db?.query(`TRUNCATE google_known, google_group_members, google_directory_users, google_missed, company_mailboxes`).catch(() => undefined);
    // The Dispatch group Manager test passed here stops GoogleGroupManage's rollback in later suites: it goes too.
    await db?.query(`UPDATE google_settings SET "checksOn" = false, "dispatchGroup" = NULL, "actionsOn" = false, "groupManagePassedAt" = NULL, version = 1 WHERE id = 1`).catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE '%.google@example.test' OR email LIKE 'google.%@example.test'`).catch(() => undefined); await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); });

  it('keeps the settings to administrators and records who changed them', async () => {
    await expect(checks.settings(itUser)).rejects.toThrow('Not Found');
    await expect(checks.update(admin, { version: 1, checksOn: true, dispatchGroup: 'dispatch@elsewhere.example' })).rejects.toThrow('Dispatch group');
    const saved = await checks.update(admin, { version: 1, checksOn: true, dispatchGroup: 'Dispatch.Google@example.test' });
    expect(saved.version).toBe(2);
    await expect(checks.update(admin, { version: 1, checksOn: false, dispatchGroup: null })).rejects.toThrow('changed by someone else');
    // A save that leaves the group out keeps it.
    const kept = await checks.update(admin, { version: 2, checksOn: true });
    expect(kept.version).toBe(2);
    expect((await checks.settings(admin)).dispatchGroup).toBe('dispatch.google@example.test');
    const settings = await checks.settings(admin);
    expect(settings).toMatchObject({ checksOn: true, dispatchGroup: 'dispatch.google@example.test', connected: true, domain: 'example.test', serviceAccount: 'reader@project.iam.gserviceaccount.example.test' });
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_SETTINGS_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toEqual({ fields: ['checksOn', 'dispatchGroup'], checksOn: true });
    // Sign in with Google: this API has no OAuth client, so turning it on is refused; a page that sends it unchanged (on, while
    // the setup was removed from the host) still saves its other settings.
    const { version } = await checks.settings(admin);
    await expect(checks.update(admin, { version, checksOn: true, signInOn: true })).rejects.toThrow('isn’t set up');
    await db.query(`UPDATE google_settings SET "signInOn" = true WHERE id = 1`);
    const savedOn = await checks.update(admin, { version, checksOn: false, signInOn: true });
    expect(savedOn.version).toBe(version + 1);
    await db.query(`UPDATE google_settings SET "signInOn" = false, "checksOn" = true WHERE id = 1`);
  });

  it('tests the connection without keeping anything from Google', async () => {
    const result = await checks.test(admin);
    expect(result.steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 9 }, { key: 'READ_GROUP', ok: true, count: 2 },
      // Section 83: the service account is a Manager of the group in the fake's Cloud Identity (looked up, read only).
      { key: 'MANAGE_GROUP', ok: true }]);
    expect(Number((await db.query(`SELECT count(*) AS n FROM google_directory_users`))[0].n)).toBe(0);
    // Signing in that never got an answer fails Sign-in, never Read users.
    tokenBroken = true;
    expect((await checks.test(admin)).steps).toEqual([{ key: 'SIGN_IN', ok: false, code: 'NETWORK' }]);
    tokenBroken = false;
  });

  it('reads every user page by page, naming only the fields it uses, and the Dispatch group', async () => {
    // Record as closed (section 87) promises that Compared with Google keeps showing a leaver's account only once there is a good read.
    const covered = async () => (await register.list({ ...itUser, role: Role.IT_SPECIALIST } as User)).accounts.find(account => account.value === 'casey.google@example.test')!.closing!.values[0].covered;
    expect(await covered()).toBe(false);
    asked.length = 0;
    const read = await checks.readNow(itUser);
    expect(read).toMatchObject({ read: true, users: 9, members: 2 });
    expect(await covered()).toBe(true);
    const lists = asked.filter(line => line.startsWith('GET /admin/directory/v1/users?'));
    expect(lists).toHaveLength(2);
    // Only the company domain: other domains in the same Google account are other companies.
    for (const line of lists) expect(new URL(line.slice(4), 'http://fake').searchParams.get('domain')).toBe('example.test');
    expect(lists.some(line => line.includes('my_customer'))).toBe(false);
    for (const line of lists) expect(decodeURIComponent(new URL(line.slice(4), 'http://fake').searchParams.get('fields') ?? '')).toBe('users(id,primaryEmail,aliases,orgUnitPath,suspended,archived,lastLoginTime,isEnrolledIn2Sv),nextPageToken');
    const stored = await db.query(`SELECT "primaryEmail", aliases, suspended, "lastLoginDay", "twoStepOn", "lastLoginAt" FROM google_directory_users ORDER BY "primaryEmail"`);
    // Section 81 slice 4: 2-step and the last sign-in time as Google gave them; nothing when Google said nothing or never signed in.
    const fact = (email: string) => stored.find((row: { primaryEmail: string }) => row.primaryEmail === email);
    expect(fact('alex.google@example.test')).toMatchObject({ twoStepOn: true });
    expect(fact('alex.google@example.test').lastLoginAt.toISOString()).toBe('2026-12-08T14:00:00.000Z');
    expect(fact('old.temp.google@example.test')).toMatchObject({ twoStepOn: false, lastLoginAt: null });
    expect(fact('casey.google@example.test')).toMatchObject({ twoStepOn: null });
    expect(stored.find((row: { primaryEmail: string }) => row.primaryEmail === 'old.temp.google@example.test')).toMatchObject({ suspended: true, lastLoginDay: null });
    expect(stored.find((row: { primaryEmail: string }) => row.primaryEmail === 'sam.google@example.test').aliases).toEqual(['sam.alias@example.test']);
    // A second Read Google now within a minute reads nothing.
    asked.length = 0;
    expect(await checks.readNow(itUser)).toMatchObject({ read: false });
    expect(asked).toHaveLength(0);
    await expect(checks.readNow(manager)).rejects.toThrow('Not Found');
  });

  it('compares every recorded company email with Google', async () => {
    const result = await checks.compare(itUser);
    const kinds = Object.fromEntries(result.rows.map(row => [row.email, row.kind]));
    expect(kinds).toMatchObject({
      'sam.google@example.test': 'MATCHING', 'jamie.foxx.google@example.test': 'NOT_IN_GOOGLE', 'alex.google@example.test': 'GROUP_MISSING',
      'casey.google@example.test': 'LEFT_ACTIVE', 'diego.google@bluebird.example.test': 'OTHER_DOMAIN', 'old.temp.google@example.test': 'NOBODY_HERE',
      'google.admin@example.test': 'STAFF_SUSPENDED', 'printer.google@example.test': 'GROUP_EXTRA', 'taylor.google@example.test': 'HELD_SUSPENDED',
      'riley.google@example.test': 'MATCHING', 'morgan.google@example.test': 'MATCHING', 'former.google@example.test': 'NOBODY_HERE',
    });
    expect(result.rows.filter(row => row.email === 'taylor.google@example.test').map(row => row.kind)).toEqual(['HELD_SUSPENDED']);
    // The sign-in day as a plain day, never the timestamp the database read gives (the page showed "signed in –").
    expect(result.rows.find(row => row.email === 'sam.google@example.test')?.google?.lastLoginDay).toBe('2026-12-08');
    expect(result.rows.find(row => row.email === 'former.google@example.test')?.here).toMatchObject({ status: 'INACTIVE' });
    // Another company's email is never reported as missing from Google.
    expect(result.rows.filter(row => row.email === 'diego.google@bluebird.example.test')).toHaveLength(1);
    expect(result.rows.find(row => row.email === 'casey.google@example.test')?.here).toMatchObject({ name: 'Casey Google', status: 'LEFT' });
    await expect(checks.compare(manager)).rejects.toThrow('Not Found');
  });

  it('offers Add and Remove on the Dispatch group rows once the Manager test passed, and records each in the person’s History (section 83 slice 2)', async () => {
    const find = (rows: { email: string; kind: string; group?: string }[], email: string) => rows.find(row => row.email === email && row.kind.startsWith('GROUP_'));
    // No buttons while the group buttons can't run (actions off, no Manager test).
    expect(find((await checks.compare(itUser)).rows, 'alex.google@example.test')).toMatchObject({ kind: 'GROUP_MISSING' });
    expect(find((await checks.compare(itUser)).rows, 'alex.google@example.test')?.group).toBeUndefined();
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'alex.google@example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });
    const [{ dispatchGroup }] = await db.query(`SELECT "dispatchGroup" FROM google_settings WHERE id = 1`);
    expect(dispatchGroup).toBe(groupName);
    await db.query(`UPDATE google_settings SET "actionsOn" = true, "groupManagePassedAt" = now() WHERE id = 1`);
    // A staff member in the group (a dispatch manager is not a dispatcher): Remove, once Google is read again.
    directory.push(person('g10', 'google.manager@example.test')); group.add('google.manager@example.test');
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    await checks.readNow(itUser);
    const rows = (await checks.compare(itUser)).rows;
    expect(find(rows, 'alex.google@example.test')).toMatchObject({ kind: 'GROUP_MISSING', group: 'ADD' });
    expect(find(rows, 'google.manager@example.test')).toMatchObject({ kind: 'GROUP_EXTRA', group: 'REMOVE', here: { userId: manager.id } });
    // Not a user in Google (an outside address in the group): no Remove, by hand.
    expect(find(rows, 'printer.google@example.test')).toMatchObject({ kind: 'GROUP_EXTRA' });
    expect(find(rows, 'printer.google@example.test')?.group).toBeUndefined();
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_EXTRA', email: 'printer.google@example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });
    // The emergency administrator gets no buttons; a dispatch manager can't use the route.
    expect(find((await checks.compare({ ...admin, emergency: true } as User)).rows, 'alex.google@example.test')?.group).toBeUndefined();
    await expect(checks.compareGroup(manager, { kind: 'GROUP_MISSING', email: 'alex.google@example.test', account: 'main' })).rejects.toThrow('Not Found');

    // Never Add while their removal is open (on their last day they're still ACTIVE): no row, and the route refuses.
    const [{ id: alexId }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Alex' AND "lastName" = 'Google'`);
    const [{ id: leaving }] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', 'SUSPEND', (now() AT TIME ZONE 'America/New_York')::date) RETURNING id`,
      [alexId, manager.id, JSON.stringify({ displayName: 'Alex Google', position: 'DISPATCHER', companyEmail: 'alex.google@example.test' })]);
    expect(find((await checks.compare(itUser)).rows, 'alex.google@example.test')).toBeUndefined();
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'alex.google@example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });
    expect(group.has('alex.google@example.test')).toBe(false);
    await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [leaving]);
    // A row marked as known gets no button, and the route refuses it; Not known any more brings the button back.
    await checks.markKnown(itUser, { kind: 'GROUP_EXTRA', email: 'google.manager@example.test', note: 'Covers dispatch on weekends.', account: 'main' });
    expect(find((await checks.compare(itUser)).rows, 'google.manager@example.test')?.group).toBeUndefined();
    await expect(checks.compareGroup(itUser, { kind: 'GROUP_EXTRA', email: 'google.manager@example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });
    expect(group.has('google.manager@example.test')).toBe(true);
    await checks.unmarkKnown(itUser, { kind: 'GROUP_EXTRA', email: 'google.manager@example.test', account: 'main' });
    expect(find((await checks.compare(itUser)).rows, 'google.manager@example.test')?.group).toBe('REMOVE');
    // A support in the group is named by their dispatch record, and Remove goes in their History.
    group.add('riley.google@example.test');
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    await checks.readNow(itUser);
    const [{ id: rileyId }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Riley' AND "lastName" = 'Google'`);
    expect(find((await checks.compare(itUser)).rows, 'riley.google@example.test')).toMatchObject({ kind: 'GROUP_EXTRA', group: 'REMOVE', here: { memberId: rileyId } });
    expect(await checks.compareGroup(itUser, { kind: 'GROUP_EXTRA', email: 'riley.google@example.test', account: 'main' })).toMatchObject({ done: 'REMOVED' });
    expect(group.has('riley.google@example.test')).toBe(false);
    expect(await db.query(`SELECT 1 FROM dispatch_events WHERE "memberId" = $1 AND event = 'GOOGLE_ACTION'`, [rileyId])).toHaveLength(1);

    // Add: as a member, recorded in Alex's History (the group, never the email); the row is no longer a difference.
    expect(await checks.compareGroup(itUser, { kind: 'GROUP_MISSING', email: 'Alex.Google@example.test', account: 'main' })).toMatchObject({ done: 'ADDED', already: false, unconfirmed: false, recorded: true });
    expect(group.has('alex.google@example.test')).toBe(true);
    const [added] = await db.query(`SELECT e.metadata FROM dispatch_events e JOIN dispatch_members m ON m.id = e."memberId" WHERE m."firstName" = 'Alex' AND m."lastName" = 'Google' AND e.event = 'GOOGLE_ACTION'`);
    expect(added.metadata).toMatchObject({ action: 'GROUP_ADD', result: 'DONE', from: 'COMPARE', group: groupName, domain: 'example.test', already: false });
    expect(JSON.stringify(added.metadata)).not.toContain('alex.google');
    expect(find((await checks.compare(itUser)).rows, 'alex.google@example.test')).toBeUndefined();
    // Remove: out of the group, recorded in the staff member's security history with no address at all.
    expect(await checks.compareGroup(admin, { kind: 'GROUP_EXTRA', email: 'google.manager@example.test', account: 'main' })).toMatchObject({ done: 'REMOVED', recorded: true });
    expect(group.has('google.manager@example.test')).toBe(false);
    const [removed] = await db.query(`SELECT "actorId", metadata FROM staff_security_events WHERE "userId" = $1 AND type = 'GOOGLE_GROUP_CHANGED'`, [manager.id]);
    expect(removed).toMatchObject({ actorId: admin.id, metadata: { action: 'GROUP_REMOVE', result: 'DONE', from: 'COMPARE', domain: 'example.test', someoneElse: false } });
    expect(JSON.stringify(removed.metadata)).not.toMatch(/@/);
    // Gone from Needs a look; pressed again, the difference isn't there any more.
    await expect(checks.compareGroup(admin, { kind: 'GROUP_EXTRA', email: 'google.manager@example.test', account: 'main' })).rejects.toMatchObject({ status: 409 });

    // DispatchGroupHistory refuses to roll back once such an event is in a History (the schema is put back for later tests).
    const before = newestMigration(db);
    try {
      await undoTo(db, 'DispatchGroupHistory1793870000000');
      expect(await latestApplied(db)).toBe('DispatchGroupHistory1793870000000');
      await expect(db.undoLastMigration()).rejects.toThrow('recorded in a History');
    } finally {
      await db.runMigrations();
      expect(await latestApplied(db)).toBe(before);
    }
    // Back as the other tests expect: Alex out of the group again, no group buttons, nothing that blocks a rollback.
    group.delete('alex.google@example.test'); directory.splice(directory.findIndex(user => user.id === 'g10'), 1);
    await db.query(`DELETE FROM dispatch_events WHERE event = 'GOOGLE_ACTION'`);
    await db.query(`DELETE FROM google_group_members WHERE email = 'alex.google@example.test'`);
    await db.query(`UPDATE google_settings SET "actionsOn" = false, "groupManagePassedAt" = NULL, "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    await checks.readNow(itUser);
  });

  it('keeps a difference marked as known out of Needs a look until Google changes', async () => {
    await checks.markKnown(itUser, { kind: 'NOBODY_HERE', email: 'Old.Temp.Google@example.test', note: 'An old shared login, kept for its files.' });
    let row = (await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test');
    expect(row?.known).toMatchObject({ note: 'An old shared login, kept for its files.' });
    // Google changes: the account is active again, so it needs a look again.
    directory.find(user => user.id === 'g4')!.suspended = false;
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    await checks.readNow(itUser);
    row = (await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test');
    expect(row?.known).toBeNull();
    // A company mailbox counts as recorded, so it isn't "nobody here" any more: it matches. One Google doesn't have may be a group: not listed.
    await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", "createdBy") VALUES ('EMAIL', 'old.temp.google@example.test', $1), ('EMAIL', 'group.google@example.test', $1)`, [itUser.id]);
    const listed = (await checks.compare(itUser)).rows;
    expect(listed.find(entry => entry.email === 'old.temp.google@example.test')?.kind).toBe('MATCHING');
    expect(listed.find(entry => entry.email === 'group.google@example.test')).toBeUndefined();
    await expect(checks.markKnown(itUser, { kind: 'NOBODY_HERE', email: 'old.temp.google@example.test', note: 'x' })).rejects.toThrow('isn’t there any more');
    // Not a mailbox but an email closed at a company someone moved from: active names them, suspended is as it should be.
    await db.query('DELETE FROM company_mailboxes');
    const [{ id: samId }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Sam' AND "lastName" = 'Google'`);
    await db.query(`INSERT INTO member_company_accounts ("memberId","companyName","companyEmail",status,"closedAt","createdBy") VALUES ($1,'Earlier','Old.Temp.Google@example.test','CLOSED',now() - interval '1 day',$2)`, [samId, itUser.id]);
    try {
      expect((await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test')).toMatchObject({ kind: 'NOBODY_HERE', here: { memberId: samId, name: 'Sam Google' } });
      // Once they have left (section 88) their own account still active is theirs, renamed too (section 99): only an address someone working here has now isn't.
      const [was] = await db.query(`SELECT status, "leftAt" FROM dispatch_members WHERE id = $1`, [samId]);
      await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = $1`, [samId]);
      expect((await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test')).toMatchObject({ kind: 'LEFT_ACTIVE', here: { memberId: samId } });
      await db.query(`UPDATE google_directory_users SET "primaryEmail" = 'successor.google@example.test', aliases = '{old.temp.google@example.test}' WHERE "primaryEmail" = 'old.temp.google@example.test'`);
      const both = async () => { const { rows } = await checks.compare(itUser); return ['old.temp.google@example.test', 'successor.google@example.test'].map(email => rows.find(entry => entry.email === email)?.kind); };
      expect(await both()).toEqual(['LEFT_ACTIVE', undefined]);
      const [{ id: rileyId }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Riley' AND "lastName" = 'Google'`);
      await db.query(`UPDATE existing_member_records SET "companyEmail" = 'successor.google@example.test' WHERE "memberId" = $1`, [rileyId]);
      expect(await both()).toEqual([undefined, 'MATCHING']);
      await db.query(`UPDATE existing_member_records SET "companyEmail" = 'riley.google@example.test' WHERE "memberId" = $1`, [rileyId]);
      await db.query(`UPDATE google_directory_users SET "primaryEmail" = 'old.temp.google@example.test', aliases = '{}' WHERE "primaryEmail" = 'successor.google@example.test'`);
      await db.query(`UPDATE dispatch_members SET status = $2, "leftAt" = $3 WHERE id = $1`, [samId, was.status, was.leftAt]);
      await db.query(`UPDATE google_directory_users SET suspended = true WHERE "primaryEmail" = 'old.temp.google@example.test'`);
      expect((await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test')).toBeUndefined();
    } finally { await db.query(`UPDATE google_directory_users SET suspended = false WHERE "primaryEmail" = 'old.temp.google@example.test'`); await db.query('DELETE FROM member_company_accounts WHERE "memberId" = $1', [samId]); }
  });

  it('lists a leaver’s account only while the last read says it is theirs and on, and IT hasn’t answered since (section 99)', async () => {
    const email = 'casey.google@example.test', row = async (address = email) => (await checks.compare(itUser)).rows.find(entry => entry.email === address);
    const [{ id: casey }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = 'Google'`), [{ id: riley }] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Riley' AND "lastName" = 'Google'`);
    const readAt = (minutes: number) => db.query(`UPDATE google_directory_users SET "readAt" = now() + make_interval(mins => $2) WHERE "googleId" = $1`, ['g3', minutes]);
    const user = (primaryEmail: string, aliases: string[]) => db.query(`UPDATE google_directory_users SET "primaryEmail" = $1, aliases = $2 WHERE "googleId" = 'g3'`, [primaryEmail, aliases]);
    expect(await row()).toMatchObject({ kind: 'LEFT_ACTIVE', here: { memberId: casey } });
    try {
      // IT confirmed it off after the read; the next read says it is still on.
      await db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy") VALUES ('EMAIL',$1,$2)`, [email, itUser.id]);
      await readAt(-5); expect(await row()).toBeUndefined();
      await readAt(5); expect(await row()).toMatchObject({ kind: 'LEFT_ACTIVE' });
      await db.query(`DELETE FROM account_closures WHERE "valueKey" = $1`, [email]);
      // Their Dispatch group row goes by when they were last read as a member, and stays while someone here uses the email.
      const extra = async () => (await checks.compare(itUser)).rows.some(entry => entry.email === email && entry.kind === 'GROUP_EXTRA');
      const member = async (minutes: number) => { await db.query(`DELETE FROM google_group_members WHERE email = $1`, [email]); await db.query(`INSERT INTO google_group_members (email, "readAt") VALUES ($1, now() + make_interval(mins => $2))`, [email, minutes]); };
      try {
        await db.query(`INSERT INTO account_closures (kind,"valueKey","checkedBy") VALUES ('EMAIL',$1,$2)`, [email, itUser.id]);
        await member(-5); expect(await extra()).toBe(false);
        await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3)`, [riley, email, itUser.id]); expect(await extra()).toBe(true);
        await db.query(`DELETE FROM member_shared_accounts WHERE "memberId" = $1`, [riley]);
        await member(5); expect(await extra()).toBe(true);
      } finally { await db.query(`DELETE FROM google_group_members WHERE email = $1`, [email]); await db.query(`DELETE FROM account_closures WHERE "valueKey" = $1`, [email]); }
      // The same for a finished removal that lists it.
      const [{ id: removal }] = await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt") VALUES ($1,$2,$2,$3,'SUSPEND',current_date,now()) RETURNING id`, [casey, manager.id, JSON.stringify({ companyEmail: email })]);
      await readAt(-5); expect(await row()).toBeUndefined();
      await readAt(5); expect(await row()).toMatchObject({ kind: 'LEFT_ACTIVE' });
      await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [removal]);
      // Renamed, it is still theirs. An alias of the account of someone working here is that person's, by name.
      await user('casey.renamed.google@example.test', [email]); expect(await row()).toMatchObject({ kind: 'LEFT_ACTIVE', here: { memberId: casey }, google: { main: 'casey.renamed.google@example.test' } });
      await db.query(`DELETE FROM google_directory_users WHERE "googleId" = 'g6'`); await user('riley.google@example.test', [email]);
      expect(await row()).toMatchObject({ kind: 'MATCHING', here: { memberId: riley, name: 'Riley Google' } });
      // Moved from dispatch to the office with the same email: their staff sign-in.
      await user(email, []); const [{ id: staffId }] = await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Casey','Google',$1,'SAFETY_STAFF','ACTIVE','x') ON CONFLICT DO NOTHING RETURNING id`, [email]);
      expect(await row()).toMatchObject({ kind: 'MATCHING', here: { userId: staffId } });
      await db.query(`DELETE FROM users WHERE id = $1`, [staffId]);
      // Gone from Google is as it should be, unless someone here still uses it.
      await db.query(`DELETE FROM google_directory_users WHERE "googleId" = 'g3'`); expect(await row()).toBeUndefined();
      await db.query(`INSERT INTO member_shared_accounts ("memberId",kind,value,"createdBy") VALUES ($1,'EMAIL',$2,$3)`, [riley, email, itUser.id]);
      expect(await row()).toMatchObject({ kind: 'NOT_IN_GOOGLE' });
      await db.query(`DELETE FROM member_shared_accounts WHERE "memberId" = $1`, [riley]);
    } finally {
      await db.query(`DELETE FROM account_closures WHERE "valueKey" = $1`, [email]); await db.query(`DELETE FROM users WHERE lower(email) = $1`, [email]); await db.query(`DELETE FROM it_removal_requests WHERE "memberId" = $1`, [casey]); await db.query(`DELETE FROM member_shared_accounts WHERE "memberId" = $1`, [riley]);
      // Google's own directory never changed: read it again.
      await db.query(`UPDATE google_directory_users SET "readAt" = now() - interval '1 minute'`); await checks.read();
    }
    expect([(await row())?.kind, (await row('riley.google@example.test'))?.kind]).toEqual(['LEFT_ACTIVE', 'MATCHING']);
  });

  it('reads one person again only when the last read is old or IT asks, and shows the last read when Google is down', async () => {
    asked.length = 0;
    const fresh = await checks.person('SAM.ALIAS@example.test');
    expect(fresh).toMatchObject({ reachable: true, user: { primaryEmail: 'sam.google@example.test' }, member: true });
    expect(asked).toHaveLength(0);
    const again = await checks.person('alex.google@example.test', true);
    expect(again).toMatchObject({ reachable: true, member: false });
    expect(asked.some(line => line.includes('/users/alex.google%40example.test?') && line.includes('fields='))).toBe(true);
    // Not in Google: remembered for five minutes, without asking again.
    asked.length = 0;
    await db.query(`INSERT INTO google_group_members (email, "readAt") VALUES ('jamie.foxx.google@example.test', now())`);
    expect((await checks.person('jamie.foxx.google@example.test', true)).user).toBeNull();
    // Not in Google: out of the stored group too.
    expect(await db.query(`SELECT 1 FROM google_group_members WHERE email = 'jamie.foxx.google@example.test'`)).toEqual([]);
    expect((await checks.person('jamie.foxx.google@example.test')).user).toBeNull();
    expect(asked.filter(line => line.includes('jamie.foxx'))).toHaveLength(1);
    failing = true;
    const down = await checks.person('sam.google@example.test', true);
    expect(down).toMatchObject({ reachable: false, user: { primaryEmail: 'sam.google@example.test' } });
    failing = false;
  });

  it('shows what Google says under a removal’s Google steps, and DIFFERS only for a step marked Completed', async () => {
    const [casey] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Casey' AND "lastName" = 'Google' ORDER BY "joinedAt" DESC LIMIT 1`);
    const [removal] = await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","emailAction","emailDone")
      VALUES ($1,$2,$2,$3,'SUSPEND',current_date,'ARCHIVE','ARCHIVED') RETURNING id`, [casey.id, manager.id, JSON.stringify({ displayName: 'Casey Google', companyEmail: 'casey.google@example.test' })]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key, status) VALUES ($1,'GOOGLE_WORKSPACE','COMPLETED'), ($1,'DISPATCH_GROUP','PENDING')`, [removal.id]);
    const check = await checks.forChecklist(itUser, 'removal', removal.id);
    expect(check).toMatchObject({ on: true, email: 'casey.google@example.test', otherDomain: false, reachable: true });
    expect(check.lines).toEqual({ GOOGLE_WORKSPACE: { state: 'ACTIVE', expected: 'ARCHIVED', verdict: 'DIFFERS' }, DISPATCH_GROUP: { state: 'NOT_MEMBER', expected: 'NOT_MEMBER', verdict: 'MATCHES' } });
    // The GM reads IT's checklists; a dispatch manager doesn't, and a made-up kind is not found.
    await expect(checks.forChecklist({ id: manager.id, role: Role.GENERAL_MANAGER } as User, 'removal', removal.id)).resolves.toMatchObject({ on: true });
    await expect(checks.forChecklist(manager, 'removal', removal.id)).rejects.toThrow('Not Found');
    await expect(checks.forChecklist(itUser, 'other', removal.id)).rejects.toThrow('Not Found');
    // A finished checklist is history: what Google says is information only.
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now() WHERE id = $1`, [removal.id]);
    expect((await checks.forChecklist(itUser, 'removal', removal.id)).lines.GOOGLE_WORKSPACE).toMatchObject({ state: 'ACTIVE', verdict: 'INFO' });
    await db.query(`UPDATE it_removal_requests SET "completedAt" = NULL WHERE id = $1`, [removal.id]);
    // Google down and the person not in the last read: nothing was checked, so no verdict.
    await db.query(`UPDATE it_removal_requests SET profile = $2 WHERE id = $1`, [removal.id, JSON.stringify({ displayName: 'Casey Google', companyEmail: 'nobody.read.google@example.test' })]);
    failing = true;
    expect(await checks.forChecklist(itUser, 'removal', removal.id, true)).toMatchObject({ reachable: false, user: null, lines: {} });
    failing = false;
    await db.query(`DELETE FROM it_removal_tasks WHERE "requestId" = $1`, [removal.id]);
    await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [removal.id]);
  });

  it('expects the account active on a leave checklist, forwarding or not, since a suspended account gets no mail', async () => {
    const [sam] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Sam' AND "lastName" = 'Google' ORDER BY "joinedAt" DESC LIMIT 1`);
    const [leave] = await db.query(`INSERT INTO member_leaves ("memberId","firstDay","backOn",reason,"recordedBy") VALUES ($1,current_date,current_date + 14,'Fictional leave',$2) RETURNING id`, [sam.id, manager.id]);
    const [request] = await db.query(`INSERT INTO it_leave_requests ("leaveId","memberId",kind,"managerId",profile,"dueOn") VALUES ($1,$2,'SUSPEND',$3,$4,current_date) RETURNING id`,
      [leave.id, sam.id, manager.id, JSON.stringify({ displayName: 'Sam Google', companyEmail: 'sam.google@example.test', emailWhileAway: 'FORWARD' })]);
    await db.query(`INSERT INTO it_leave_tasks ("requestId", key, status) VALUES ($1,'GOOGLE_WORKSPACE','COMPLETED')`, [request.id]);
    expect((await checks.forChecklist(itUser, 'leave', request.id, true)).lines).toEqual({ GOOGLE_WORKSPACE: { state: 'ACTIVE', expected: 'ACTIVE', verdict: 'MATCHES' } });
    await db.query(`DELETE FROM it_leave_tasks WHERE "requestId" = $1`, [request.id]);
    await db.query(`DELETE FROM it_leave_requests WHERE id = $1`, [request.id]);
    await db.query(`DELETE FROM member_leaves WHERE id = $1`, [leave.id]);
  });

  it('never saves the members of a Dispatch group an administrator replaced while the read ran', async () => {
    const before = await db.query(`SELECT email FROM google_group_members ORDER BY email`);
    beforeMembers = () => db.query(`UPDATE google_settings SET "dispatchGroup" = 'other.group@example.test' WHERE id = 1`);
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    group.add('someone.else@example.test');
    expect(await checks.readNow(itUser)).toMatchObject({ read: true, members: null });
    expect(await db.query(`SELECT email FROM google_group_members ORDER BY email`)).toEqual(before);
    group.delete('someone.else@example.test');
    await db.query(`UPDATE google_settings SET "dispatchGroup" = 'dispatch.google@example.test' WHERE id = 1`);
  });

  it('treats a Dispatch group not read yet as unknown, and counts only direct members, as the full read does', async () => {
    const version = (await checks.settings(admin)).version;
    const saved = await checks.update(admin, { version, checksOn: true, dispatchGroup: 'new.group@example.test' });
    // Just set: nobody is reported missing from it, and a checklist shows no group line.
    const rows = (await checks.compare(itUser)).rows;
    expect(rows.filter(row => row.kind === 'GROUP_MISSING' || row.kind === 'GROUP_EXTRA')).toEqual([]);
    expect((await checks.person('sam.google@example.test')).member).toBeNull();
    await checks.update(admin, { version: saved.version, checksOn: true, dispatchGroup: 'dispatch.google@example.test' });
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    expect(await checks.readNow(itUser)).toMatchObject({ read: true, members: 2 });
    // In the group through a group inside it: not a member by either read, and never saved as one.
    nested.add('riley.google@example.test');
    expect((await checks.person('riley.google@example.test', true)).member).toBe(false);
    expect(await db.query(`SELECT email FROM google_group_members WHERE email = 'riley.google@example.test'`)).toEqual([]);
    nested.delete('riley.google@example.test');
    // A mistyped or deleted Dispatch group leaves membership unknown and still reads the person.
    groupName = 'gone@example.test';
    expect(await checks.person('sam.google@example.test', true)).toMatchObject({ reachable: true, user: { primaryEmail: 'sam.google@example.test' }, member: null });
    groupName = 'dispatch.google@example.test';
  });

  it('keeps a person read made after the full read started, and tries again once with a new token', async () => {
    // A checklist read stamped after the listing began (simulated in the future) outlives the full read.
    await db.query(`UPDATE google_directory_users SET suspended = true, "readAt" = now() + interval '1 minute' WHERE "primaryEmail" = 'alex.google@example.test'`);
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    rejectOnce = true; tokens = 0;
    expect(await checks.readNow(itUser)).toMatchObject({ read: true });
    expect(tokens).toBe(1);
    expect((await db.query(`SELECT suspended FROM google_directory_users WHERE "primaryEmail" = 'alex.google@example.test'`))[0].suspended).toBe(true);
    await db.query(`UPDATE google_directory_users SET suspended = false, "readAt" = now() WHERE "primaryEmail" = 'alex.google@example.test'`);
    // Someone a checklist found in no Google user after the read began isn't brought back by it.
    await db.query(`INSERT INTO google_missed (email, "missedAt") VALUES ('old.temp.google@example.test', now() + interval '1 minute')`);
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    expect(await checks.readNow(itUser)).toMatchObject({ read: true });
    expect(await db.query(`SELECT 1 FROM google_directory_users WHERE "primaryEmail" = 'old.temp.google@example.test'`)).toEqual([]);
    await db.query(`DELETE FROM google_missed`);
  });

  it('saves the users when the Dispatch group can’t be read, and says why', async () => {
    groupName = 'gone@example.test';
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    expect(await checks.readNow(itUser)).toMatchObject({ read: true, members: null });
    expect(await checks.compare(itUser)).toMatchObject({ failureCode: null, groupFailureCode: 'HTTP_404', hasGroup: false });
    // System health says so too, until the group can be read.
    const job = async () => (await db.query(`SELECT "failureCode", "lastFailedAt" IS NOT NULL AND ("lastOkAt" IS NULL OR "lastFailedAt" > "lastOkAt") AS failing FROM job_runs WHERE job = 'GOOGLE_READ'`))[0];
    expect(await job()).toEqual({ failureCode: 'HTTP_404', failing: true });
    // Membership is unknown until the group can be read: no group rows, and no group line on a checklist.
    expect((await checks.compare(itUser)).rows.filter(row => row.kind === 'GROUP_MISSING' || row.kind === 'GROUP_EXTRA')).toEqual([]);
    expect((await checks.person('sam.google@example.test')).member).toBeNull();
    groupName = 'dispatch.google@example.test';
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    await checks.readNow(itUser);
    expect((await checks.compare(itUser)).groupFailureCode).toBeNull();
    expect((await job()).failing).toBe(false);
  });

  it('lets one API instance read at a time', async () => {
    await db.query(`UPDATE google_settings SET "readingUntil" = now() + interval '1 minute', "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    asked.length = 0;
    const finished = async () => (await db.query(`SELECT "lastFinishedAt" FROM job_runs WHERE job = 'GOOGLE_READ'`))[0]?.lastFinishedAt, before = await finished();
    expect(before).toBeInstanceOf(Date);
    expect(await checks.readNow(itUser)).toEqual({ read: false, reading: true });
    expect(asked).toHaveLength(0);
    // Section 90: another instance's read isn't this job finishing, so a lease nobody releases turns it Late.
    expect(await finished()).toEqual(before);
    await db.query(`UPDATE google_settings SET "readingUntil" = NULL WHERE id = 1`);
  });

  it('never flags an account IT is restoring, and counts a setup only while its Google step is open', async () => {
    const [taylor] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Taylor' AND "lastName" = 'Google' ORDER BY "joinedAt" DESC LIMIT 1`);
    const kind = async () => (await checks.compare(itUser)).rows.find(row => row.email === 'taylor.google@example.test')?.kind;
    // An equipment-only setup explains nothing.
    const [setup] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile) VALUES ('RESTORE', $1, $2, $2, '{}') RETURNING id`, [taylor.id, manager.id]);
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key, status) VALUES ($1, 'EQUIPMENT', 'PENDING')`, [setup.id]);
    expect(await kind()).toBe('HELD_SUSPENDED');
    // A restore whose Google Workspace step is still open: expected.
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key, status) VALUES ($1, 'GOOGLE_WORKSPACE', 'IN_PROGRESS')`, [setup.id]);
    expect(await kind()).toBe('MATCHING');
    await db.query(`DELETE FROM it_onboarding_tasks WHERE "requestId" = $1`, [setup.id]);
    await db.query(`DELETE FROM it_onboarding_requests WHERE id = $1`, [setup.id]);
  });

  it('never flags someone suspended after IT finished their removal', async () => {
    const [taylor] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Taylor' AND "lastName" = 'Google' ORDER BY "joinedAt" DESC LIMIT 1`);
    // A removal weeks away doesn't explain a suspended account; one asked for now does.
    const [later] = await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn") VALUES ($1,$2,$2,$3,'SUSPEND',current_date + 30) RETURNING id`,
      [taylor.id, manager.id, JSON.stringify({ displayName: 'Taylor Google', companyEmail: 'taylor.google@example.test' })]);
    expect((await checks.compare(itUser)).rows.find(row => row.email === 'taylor.google@example.test')?.kind).toBe('HELD_SUSPENDED');
    await db.query(`UPDATE it_removal_requests SET "removeNowAt" = now(), "removeNowReason" = 'Fictional reason' WHERE id = $1`, [later.id]);
    expect((await checks.compare(itUser)).rows.find(row => row.email === 'taylor.google@example.test')?.kind).toBe('MATCHING');
    await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [later.id]);
    const [removal] = await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn","completedAt") VALUES ($1,$2,$2,$3,'SUSPEND',current_date,now()) RETURNING id`,
      [taylor.id, manager.id, JSON.stringify({ displayName: 'Taylor Google', companyEmail: 'taylor.google@example.test' })]);
    expect((await checks.compare(itUser)).rows.find(row => row.email === 'taylor.google@example.test')?.kind).toBe('MATCHING');
    await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [removal.id]);
  });

  it('records a failed read with a safe code and keeps the last good read', async () => {
    failing = true;
    await db.query(`UPDATE google_settings SET "lastReadAt" = now() - interval '2 minutes' WHERE id = 1`);
    expect(await checks.readNow(itUser)).toMatchObject({ read: false, failureCode: 'HTTP_5XX' });
    failing = false;
    const settings = await checks.settings(admin);
    expect(settings.lastFailureCode).toBe('HTTP_5XX');
    expect(settings.users).toBeGreaterThan(0);
    const [run] = await db.query(`SELECT "failureCode" FROM job_runs WHERE job = 'GOOGLE_READ'`);
    expect(run.failureCode).toBe('HTTP_5XX');
  });

  // Section 85 slice 2: saving a step refreshes the lines, so the step is judged by a read from after it was saved.
  it('judges a step IT just completed by hand with a read from after it', async () => {
    const [sam] = await db.query(`SELECT id FROM dispatch_members WHERE "firstName" = 'Sam' AND "lastName" = 'Google'`), account = directory.find(user => user.primaryEmail === 'sam.google@example.test')!;
    const before = { ...account }; Object.assign(account, { suspended: false, archived: false });
    const [{ id }] = await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","emailAction","dueOn") VALUES ($1,$2,$2,$3,'SUSPEND','SUSPEND',current_date) RETURNING id`,
      [sam.id, manager.id, JSON.stringify({ displayName: 'Sam Google', companyEmail: 'sam.google@example.test', ringCentralNumber: null })]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId",key,status) VALUES ($1,'GOOGLE_WORKSPACE','PENDING')`, [id]);
    expect((await checks.forChecklist(itUser, 'removal', id, true)).lines.GOOGLE_WORKSPACE).toMatchObject({ verdict: 'INFO', state: 'ACTIVE' });
    account.suspended = true;
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED', "updatedAt" = clock_timestamp() WHERE "requestId" = $1`, [id]);
    // A confirmed one-click action keeps the reading it saved; a step done by hand is read again.
    await db.query(`INSERT INTO it_removal_activity ("requestId","actorId",event,metadata) VALUES ($1,$2,'GOOGLE_ACTION','{"result":"DONE"}')`, [id, itUser.id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.GOOGLE_WORKSPACE).toMatchObject({ state: 'ACTIVE' });
    await db.query(`DELETE FROM it_removal_activity WHERE "requestId" = $1`, [id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.GOOGLE_WORKSPACE).toMatchObject({ verdict: 'MATCHES', state: 'SUSPENDED' });
    Object.assign(account, before); await checks.person('sam.google@example.test', true);
    await db.query(`DELETE FROM it_removal_tasks WHERE "requestId" = $1`, [id]); await db.query(`DELETE FROM it_removal_requests WHERE id = $1`, [id]);
  });

  it('a good read deletes what was kept on and no longer holds (section 99, slice 9), and leaves the page’s own marks', async () => {
    await db.query(`TRUNCATE google_known`); await db.query(`INSERT INTO google_known (kind, "valueKey", fingerprint, note, "markedBy") VALUES ('REPLACED','casey.google@example.test','x','For DAT.',$1), ('NOBODY_HERE','former.google@example.test','x','A vendor.',$1)`, [admin.id]);
    const reader = checks as unknown as { read: (source: unknown) => Promise<{ read: boolean }>; sources: { main: () => unknown } }; expect(await reader.read(reader.sources.main())).toMatchObject({ read: true });
    expect(await db.query('SELECT kind FROM google_known')).toEqual([{ kind: 'NOBODY_HERE' }]);
  });

  it('refuses to roll back once the checks were set up, and drops everything when nothing was', async () => {
    await db.query(`DELETE FROM staff_google_links`);
    await db.query(`UPDATE google_settings SET "signInOn" = false WHERE id = 1`);
    await undoTo(db, 'GoogleChecks1793610000000'); // every newer migration, with nothing recorded
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`TRUNCATE google_known`);
    await db.query(`UPDATE google_settings SET "checksOn" = false, version = 1 WHERE id = 1`);
    await db.undoLastMigration();
    expect((await db.query(`SELECT to_regclass('google_settings') AS t`))[0].t).toBeNull();
    await db.runMigrations();
  });
});
