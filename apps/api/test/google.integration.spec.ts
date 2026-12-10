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
import { Role, type User } from '../src/modules/users/user.entity';

// Section 71 part 2 (read-only Google checks, approved to build Dec 10, 2026) against a local fake of Google's token
// endpoint and Directory API, in a dedicated *_test database. Fictional people and emails only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
interface FakeUser { id: string; primaryEmail: string; aliases?: string[]; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginTime: string }
integration('Google Workspace read-only checks (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, checks: GoogleChecksService, close: () => Promise<void>;
  const asked: string[] = [];
  let failing = false, tokenBroken = false;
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
      if (url.pathname === '/token') return tokenBroken ? void req.socket.destroy() : send(200, { access_token: 'fake-token', expires_in: 3600 });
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
      const has = url.pathname.match(/^\/admin\/directory\/v1\/groups\/[^/]+\/hasMember\/(.+)$/);
      if (has) return send(200, { isMember: group.has(decodeURIComponent(has[1]).toLowerCase()) });
      if (/^\/admin\/directory\/v1\/groups\/[^/]+\/members$/.test(url.pathname)) {
        const hook = beforeMembers; beforeMembers = null;
        return void (hook ? hook() : Promise.resolve()).then(() => send(200, { members: [...group].map(email => ({ email, type: 'USER' })) }));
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
    checks = app.get(GoogleChecksService);
    close = async () => { await app.close(); };
    await db.query(`TRUNCATE google_known, google_group_members, google_directory_users, company_mailboxes`);
    await db.query(`UPDATE google_settings SET "checksOn" = false, "dispatchGroup" = NULL, version = 1, "lastReadAt" = NULL, "lastGoodReadAt" = NULL, "lastFailureCode" = NULL WHERE id = 1`);
    const staff = async (email: string, role: string) => {
      const [found] = await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
      if (found) { await db.query(`UPDATE users SET status = 'ACTIVE', role = $2 WHERE id = $1`, [found.id, role]); return found.id as string; }
      return (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id as string;
    };
    admin.id = await staff('google.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('google.it@example.test', 'IT_SPECIALIST');
    manager.id = await staff('google.manager@example.test', 'DISPATCHER_MANAGER');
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
    directory.push(person('g1', 'sam.google@example.test', { aliases: ['sam.alias@example.test'] }), person('g2', 'alex.google@example.test'), person('g3', 'casey.google@example.test'),
      person('g4', 'old.temp.google@example.test', { orgUnitPath: '/', suspended: true, lastLoginTime: '1970-01-01T00:00:00.000Z' }),
      person('g5', 'google.admin@example.test', { orgUnitPath: '/IT', suspended: true }), person('g6', 'riley.google@example.test'), person('g7', 'morgan.google@example.test'),
      person('g8', 'taylor.google@example.test', { suspended: true }));
    group.add('sam.google@example.test').add('printer.google@example.test');
  }, 60000);
  afterAll(async () => { await close?.(); await db?.destroy(); await new Promise(done => server?.close(done)); });

  it('keeps the settings to administrators and records who changed them', async () => {
    await expect(checks.settings(itUser)).rejects.toThrow('Not Found');
    await expect(checks.update(admin, { version: 1, checksOn: true, dispatchGroup: 'dispatch@elsewhere.example' })).rejects.toThrow('Dispatch group');
    const saved = await checks.update(admin, { version: 1, checksOn: true, dispatchGroup: 'Dispatch.Google@example.test' });
    expect(saved.version).toBe(2);
    await expect(checks.update(admin, { version: 1, checksOn: false, dispatchGroup: null })).rejects.toThrow('changed by someone else');
    const settings = await checks.settings(admin);
    expect(settings).toMatchObject({ checksOn: true, dispatchGroup: 'dispatch.google@example.test', connected: true, domain: 'example.test', serviceAccount: 'reader@project.iam.gserviceaccount.example.test' });
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_SETTINGS_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toEqual({ fields: ['checksOn', 'dispatchGroup'], checksOn: true });
  });

  it('tests the connection without keeping anything from Google', async () => {
    const result = await checks.test(admin);
    expect(result.steps).toEqual([{ key: 'SIGN_IN', ok: true }, { key: 'READ_USERS', ok: true, count: 8 }, { key: 'READ_GROUP', ok: true, count: 2 }]);
    expect(Number((await db.query(`SELECT count(*) AS n FROM google_directory_users`))[0].n)).toBe(0);
    // Signing in that never got an answer fails Sign-in, never Read users.
    tokenBroken = true;
    expect((await checks.test(admin)).steps).toEqual([{ key: 'SIGN_IN', ok: false, code: 'NETWORK' }]);
    tokenBroken = false;
  });

  it('reads every user page by page, naming only the fields it uses, and the Dispatch group', async () => {
    asked.length = 0;
    const read = await checks.readNow(itUser);
    expect(read).toMatchObject({ read: true, users: 8, members: 2 });
    const lists = asked.filter(line => line.startsWith('GET /admin/directory/v1/users?'));
    expect(lists).toHaveLength(2);
    for (const line of lists) expect(decodeURIComponent(new URL(line.slice(4), 'http://fake').searchParams.get('fields') ?? '')).toBe('users(id,primaryEmail,aliases,orgUnitPath,suspended,archived,lastLoginTime),nextPageToken');
    const stored = await db.query(`SELECT "primaryEmail", aliases, suspended, "lastLoginDay" FROM google_directory_users ORDER BY "primaryEmail"`);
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
      'riley.google@example.test': 'MATCHING', 'morgan.google@example.test': 'MATCHING',
    });
    // Another company's email is never reported as missing from Google.
    expect(result.rows.filter(row => row.email === 'diego.google@bluebird.example.test')).toHaveLength(1);
    expect(result.rows.find(row => row.email === 'casey.google@example.test')?.here).toMatchObject({ name: 'Casey Google', status: 'LEFT' });
    await expect(checks.compare(manager)).rejects.toThrow('Not Found');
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
    // A company mailbox counts as recorded, so it isn't "nobody here" any more.
    await db.query(`INSERT INTO company_mailboxes (kind, "valueKey", "createdBy") VALUES ('EMAIL', 'old.temp.google@example.test', $1)`, [itUser.id]);
    expect((await checks.compare(itUser)).rows.find(entry => entry.email === 'old.temp.google@example.test')).toBeUndefined();
    await expect(checks.markKnown(itUser, { kind: 'NOBODY_HERE', email: 'old.temp.google@example.test', note: 'x' })).rejects.toThrow('isn’t there any more');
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
    expect((await checks.person('jamie.foxx.google@example.test', true)).user).toBeNull();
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

  it('refuses to roll back once the checks were set up, and drops everything when nothing was', async () => {
    await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    await db.query(`TRUNCATE google_known`);
    await db.query(`UPDATE google_settings SET "checksOn" = false, version = 1 WHERE id = 1`);
    await db.undoLastMigration();
    expect((await db.query(`SELECT to_regclass('google_settings') AS t`))[0].t).toBeNull();
    await db.runMigrations();
  });
});
