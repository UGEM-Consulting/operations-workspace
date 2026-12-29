import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { GoogleModule } from '../src/modules/google/google.module';
import { GoogleActionsService } from '../src/modules/google/google-actions';
import { trackJob } from '../src/modules/health/job-runs';
import { GoogleChecksService } from '../src/modules/google/google.service';
import { Role, type User } from '../src/modules/users/user.entity';
import { undoTo } from './migrations';
import { followUpsOnReturn, markFollowUpDone } from '../src/modules/it/follow-ups';

// Section 71 part 3, one-click actions (approved Dec 11, 2026), against a local fake of Google's token endpoint and
// Directory API that also accepts writes, in a dedicated *_test database. Fictional people and emails only.
// Due dates are US Eastern days; the database's own CURRENT_DATE (UTC) is already tomorrow every evening.
const TODAY = `(now() AT TIME ZONE 'America/New_York')::date`;
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
interface FakeUser { id: string; primaryEmail: string; orgUnitPath: string; suspended: boolean; archived: boolean; lastLoginTime: string; password?: string; changePasswordAtNextLogin?: boolean; name?: unknown }
integration('Google one-click actions (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, actions: GoogleActionsService, checks: GoogleChecksService, config: ConfigService, close: () => Promise<void>;
  const writes: string[] = [], scopes: string[] = [];
  const directory: FakeUser[] = [];
  let refuse: { path: RegExp; status: number; reason?: string } | null = null;
  // Real Google answers 403, not 404, to a custom-role admin asking for a user that doesn't exist (seen on staging).
  let unknownAs403 = false;
  const transfers = new Map<string, string>();
  // Section 83: the Dispatch group in Cloud Identity (email → role), with the service account as its Manager.
  const groupRoles = new Map<string, string>([['actions@project.iam.gserviceaccount.example.test', 'MANAGER']]);
  const signedOut = new Set<string>(), appPasswords = new Map<string, number[]>(), appAccess = new Map<string, string[]>();
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User, gm = { id: '', role: Role.GENERAL_MANAGER } as User;
  const user = (email: string) => directory.find(item => item.primaryEmail === email);

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        const url = new URL(req.url ?? '/', 'http://fake');
        const send = (status: number, value?: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'x-goog-request-id': `req-${writes.length}` }); res.end(value === undefined ? '' : JSON.stringify(value)); };
        if (url.pathname === '/token') {
          const assertion = new URLSearchParams(body).get('assertion') ?? '';
          scopes.push(JSON.parse(Buffer.from(assertion.split('.')[1], 'base64url').toString()).scope);
          return send(200, { access_token: 'fake-token', expires_in: 3600 });
        }
        if (req.headers.authorization !== 'Bearer fake-token') return send(401, {});
        if (req.method !== 'GET') writes.push(`${req.method} ${url.pathname}`);
        if (refuse && refuse.path.test(`${req.method} ${url.pathname}`)) { const { status, reason } = refuse; refuse = null; return send(status, { error: { message: 'refused', ...(reason ? { errors: [{ reason, message: 'Precondition check failed.' }] } : {}) } }); }
        const input = body ? JSON.parse(body) as Record<string, unknown> : {};
        if (url.pathname === '/admin/directory/v1/users' && req.method === 'GET') {
          const wanted = (url.searchParams.get('query') ?? '').replace(/^email:/, '');
          return send(200, { users: directory.filter(item => item.primaryEmail === wanted) });
        }
        if (url.pathname === '/admin/directory/v1/users' && req.method === 'POST') {
          directory.push({ id: `g${directory.length + 1}`, primaryEmail: String(input.primaryEmail), orgUnitPath: String(input.orgUnitPath), suspended: false, archived: false, lastLoginTime: '1970-01-01T00:00:00.000Z',
            password: String(input.password), changePasswordAtNextLogin: input.changePasswordAtNextLogin === true, name: input.name });
          return send(200, { id: `g${directory.length}` });
        }
        // Section 71 part B, slice 3: Google's Data Transfer.
        if (url.pathname === '/admin/datatransfer/v1/applications') return send(200, { applications: [{ id: '55656082996', name: 'Drive and Docs' }, { id: '435070579839', name: 'Calendar' }] });
        if (url.pathname === '/admin/datatransfer/v1/transfers' && req.method === 'POST') {
          const id = `t${transfers.size + 1}`; transfers.set(id, 'new');
          expect(input).toMatchObject({ applicationDataTransfers: [{ applicationId: '55656082996', applicationTransferParams: [{ key: 'PRIVACY_LEVEL', value: ['SHARED', 'PRIVATE'] }] }] });
          return send(200, { id, oldOwnerUserId: input.oldOwnerUserId, newOwnerUserId: input.newOwnerUserId });
        }
        const transfer = url.pathname.match(/^\/admin\/datatransfer\/v1\/transfers\/(.+)$/);
        if (transfer) return transfers.has(transfer[1]) ? send(200, { overallTransferStatusCode: transfers.get(transfer[1]) }) : send(404, {});
        const sub = url.pathname.match(/^\/admin\/directory\/v1\/users\/([^/]+)\/(signOut|asps|tokens)(?:\/(.+))?$/);
        if (sub) {
          const email = decodeURIComponent(sub[1]);
          if (sub[2] === 'signOut') { signedOut.add(email); return send(204); }
          if (sub[2] === 'asps') { if (req.method === 'GET') return send(200, { items: (appPasswords.get(email) ?? []).map(codeId => ({ codeId })) }); appPasswords.set(email, (appPasswords.get(email) ?? []).filter(id => String(id) !== sub[3])); return send(204); }
          if (req.method === 'GET') return send(200, { items: (appAccess.get(email) ?? []).map(clientId => ({ clientId })) });
          appAccess.set(email, (appAccess.get(email) ?? []).filter(id => id !== decodeURIComponent(sub[3]))); return send(204);
        }
        // Section 83: Cloud Identity's group calls (the fake serves them on the same host), and the Directory's group reads.
        if (url.pathname === '/v1/groups:lookup') return url.searchParams.get('groupKey.id') === 'dispatch@example.test' ? send(200, { name: 'groups/g1' }) : send(404, {});
        if (url.pathname === '/v1/groups/g1/memberships:lookup') { const id = url.searchParams.get('memberKey.id') ?? ''; return groupRoles.has(id) ? send(200, { name: `groups/g1/memberships/${Buffer.from(id).toString('hex')}` }) : send(404, {}); }
        if (url.pathname === '/v1/groups/g1/memberships' && req.method === 'POST') {
          expect(input).toEqual({ preferredMemberKey: { id: expect.any(String) }, roles: [{ name: 'MEMBER' }] });
          groupRoles.set((input.preferredMemberKey as { id: string }).id, 'MEMBER'); return send(200, { done: true, response: {} });
        }
        const membership = url.pathname.match(/^\/v1\/groups\/g1\/memberships\/([0-9a-f]+)$/);
        if (membership) {
          const id = Buffer.from(membership[1], 'hex').toString();
          if (!groupRoles.has(id)) return send(404, {});
          if (req.method === 'DELETE') { groupRoles.delete(id); return send(200, { done: true, response: {} }); }
          return send(200, { name: url.pathname.slice(4), roles: groupRoles.get(id) === 'MEMBER' ? [{ name: 'MEMBER' }] : [{ name: 'MEMBER' }, { name: groupRoles.get(id) }] });
        }
        const has = url.pathname.match(/^\/admin\/directory\/v1\/groups\/([^/]+)\/(hasMember|members)\/?([^/]*)$/);
        if (has && decodeURIComponent(has[1]) === 'dispatch@example.test') {
          if (has[2] === 'hasMember') return send(200, { isMember: groupRoles.has(decodeURIComponent(has[3])) });
          if (has[3]) return groupRoles.has(decodeURIComponent(has[3])) ? send(200, { email: decodeURIComponent(has[3]), type: 'USER' }) : send(404, {});
          return send(200, { members: [...groupRoles.keys()].map(email => ({ email, type: 'USER' })) });
        }
        const one = url.pathname.match(/^\/admin\/directory\/v1\/users\/(.+)$/);
        if (one) {
          const key = decodeURIComponent(one[1]).toLowerCase(), found = user(key) ?? directory.find(item => item.id === key || (item as { aliases?: string[] }).aliases?.includes(key));
          if (!found) return send(unknownAs403 ? 403 : 404, { error: { message: unknownAs403 ? 'Not Authorized to access this resource/api' : 'no such user' } });
          if (req.method === 'PUT') Object.assign(found, input);
          if (req.method === 'DELETE') { directory.splice(directory.indexOf(found), 1); return send(204); }
          return send(200, found);
        }
        return send(404, {});
      });
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const key = Buffer.from(JSON.stringify({ type: 'service_account', client_email: 'actions@project.iam.gserviceaccount.example.test',
      private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) })).toString('base64');
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      GOOGLE_SERVICE_ACCOUNT_KEY_BASE64: key, GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_DRIVE_TRANSFER: 'true', GOOGLE_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), GoogleModule] }).compile();
    const app = module.createNestApplication(); await app.init();
    actions = app.get(GoogleActionsService); checks = app.get(GoogleChecksService); config = app.get(ConfigService);
    close = async () => { await app.close(); };
    await db.query(`TRUNCATE google_known, google_group_members, google_directory_users, google_missed`);
    await db.query(`UPDATE google_settings SET "checksOn" = true, "actionsOn" = false, "licensesConfirmedAt" = NULL, "licensesConfirmedBy" = NULL, "forwardingOffConfirmedAt" = NULL, "forwardingOffConfirmedBy" = NULL,
      "dispatchGroup" = NULL, version = 1 WHERE id = 1`);
    await db.query(`DELETE FROM login_attempts`);
    const staff = async (email: string, role: string) => {
      const [found] = await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
      if (found) { await db.query(`UPDATE users SET status = 'ACTIVE', role = $2 WHERE id = $1`, [found.id, role]); return found.id as string; }
      return (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id as string;
    };
    admin.id = await staff('actions.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('actions.it@example.test', 'IT_SPECIALIST'); gm.id = await staff('actions.gm@example.test', 'GENERAL_MANAGER');
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Actions'`;
    for (const [tasks, requests] of [['it_onboarding_tasks', 'it_onboarding_requests'], ['it_removal_tasks', 'it_removal_requests']]) {
      await db.query(`DELETE FROM ${tasks.replace('tasks', 'activity')} WHERE "requestId" IN (SELECT id FROM ${requests} WHERE "memberId" IN (${ours}))`);
      await db.query(`DELETE FROM ${tasks} WHERE "requestId" IN (SELECT id FROM ${requests} WHERE "memberId" IN (${ours}))`);
      await db.query(`DELETE FROM ${requests} WHERE "memberId" IN (${ours})`);
    }
    await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Actions'`);
  }, 60000);
  afterAll(async () => {
    // Its records go, so another test file can still roll GoogleActions back (it refuses while an action is recorded).
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Actions'`;
    for (const [tasks, requests] of [['it_onboarding_tasks', 'it_onboarding_requests'], ['it_removal_tasks', 'it_removal_requests']]) {
      await db?.query(`DELETE FROM ${tasks.replace('tasks', 'activity')} WHERE "requestId" IN (SELECT id FROM ${requests} WHERE "memberId" IN (${ours}))`).catch(() => undefined);
      await db?.query(`DELETE FROM ${tasks} WHERE "requestId" IN (SELECT id FROM ${requests} WHERE "memberId" IN (${ours}))`).catch(() => undefined);
      await db?.query(`DELETE FROM ${requests} WHERE "memberId" IN (${ours})`).catch(() => undefined);
    }
    await db?.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Actions'`).catch(() => undefined);
    await db?.query(`UPDATE google_settings SET "groupManagePassedAt" = NULL, "actionsOn" = false, "licensesConfirmedAt" = NULL, "licensesConfirmedBy" = NULL, "forwardingOffConfirmedAt" = NULL, "forwardingOffConfirmedBy" = NULL, "checksOn" = false, version = 1 WHERE id = 1`).catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'actions.%@example.test'`).catch(() => undefined);
    await close?.(); await db?.destroy(); await new Promise(done => server?.close(done));
  });

  const member = async (first: string, position = 'SUPPORT', status = 'ACTIVE') =>
    (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt","leftAt") VALUES ($1,'Actions',$2::varchar,$3,now(),CASE WHEN $2::varchar = 'LEFT' THEN now() END) RETURNING id`, [first, status, position]))[0].id as string;
  const setup = async (purpose: 'SUPPORT' | 'REHIRE', memberId: string, email: string | null, restoreKeys: string[] = []) => {
    const [row] = await db.query(`INSERT INTO it_onboarding_requests (purpose, "memberId", "managerId", "requestedBy", profile, "companyEmail", "restoreKeys") VALUES ($1, $2, $3, $3, $4, $5, $6) RETURNING id`,
      [purpose, memberId, admin.id, JSON.stringify({ preferredAmericanFirstName: 'Robin', preferredAmericanLastName: 'Actions', legalFirstName: null, legalLastName: null, proposedDisplayName: 'Robin Actions',
        personalPhoneNumber: null, workPhoneNumber: null, personalEmail: null, mcName: 'Northwind', teamLead: '', jobTitle: '' }), email, restoreKeys]);
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'GOOGLE_WORKSPACE')`, [row.id]);
    return row.id as string;
  };
  const removal = async (memberId: string, email: string, emailAction: string, dueOn = TODAY, shared: unknown = undefined) => {
    const [row] = await db.query(`INSERT INTO it_removal_requests ("memberId", "managerId", "createdBy", profile, "emailAfter", "emailAction", "dueOn") VALUES ($1, $2, $2, $3, 'SUSPEND', $4, ${dueOn}) RETURNING id`,
      [memberId, admin.id, JSON.stringify({ displayName: 'Robin Actions', companyEmail: email, ringCentralNumber: null, mcName: 'Northwind', teamName: null, setUpAt: null, ...(shared ? { shared } : {}) }), emailAction]);
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'GOOGLE_WORKSPACE')`, [row.id]);
    return row.id as string;
  };
  const activity = async (table: string, id: string): Promise<Record<string, unknown>[]> => (await db.query(`SELECT metadata FROM ${table} WHERE "requestId" = $1 AND event = 'GOOGLE_ACTION' ORDER BY "createdAt"`, [id])).map((row: { metadata: Record<string, unknown> }) => row.metadata);

  it('changes nothing until an administrator turns actions on, and offers nothing to the GM', async () => {
    const id = await setup('SUPPORT', await member('Off'), 'off.actions@example.test');
    await expect(actions.create(itUser, id, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('turned off');
    expect((await checks.forChecklist(itUser, 'setup', id)).actions).toBeUndefined();
    const { version } = await checks.settings(admin);
    // Actions need the checks on (they're offered from what the checks read).
    await expect(checks.update(admin, { version, checksOn: false, actionsOn: true })).rejects.toThrow('read-only checks first');
    await checks.update(admin, { version, checksOn: true, actionsOn: true });
    // Create waits for the license confirmation.
    expect((await checks.forChecklist(itUser, 'setup', id)).actions).toEqual({ waiting: 'LICENSES' });
    await expect(actions.create(itUser, id, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('licenses');
    const settings = await checks.settings(admin);
    await checks.update(admin, { version: settings.version, checksOn: true, licensesConfirmed: true, forwardingOffConfirmed: true });
    const after = await checks.settings(admin);
    expect(after.actions).toMatchObject({ on: true, licensesConfirmedBy: 'Fictional Staff', forwardingOffConfirmedBy: 'Fictional Staff' });
    const [event] = await db.query(`SELECT metadata FROM staff_security_events WHERE type = 'GOOGLE_SETTINGS_CHANGED' AND "actorId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [admin.id]);
    expect(event.metadata).toMatchObject({ fields: ['licensesConfirmed', 'forwardingOffConfirmed'], licensesConfirmed: true, forwardingOffConfirmed: true });
    expect((await checks.forChecklist(gm, 'setup', id)).actions).toBeUndefined();
    await expect(actions.create(gm, id, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('Not Found');
  });

  it('creates the account once, in the unit, with a password that must change and is never kept', async () => {
    const id = await setup('SUPPORT', await member('Robin'), 'robin.actions@example.test');
    expect((await checks.forChecklist(itUser, 'setup', id)).actions).toEqual({ create: { email: 'robin.actions@example.test', givenName: 'Robin', familyName: 'Actions', unit: '/Support' } });
    const made = await actions.create(itUser, id, { givenName: 'Robin', familyName: 'Actions' });
    expect(made).toMatchObject({ email: 'robin.actions@example.test', unit: '/Support', password: expect.any(String) });
    expect(user('robin.actions@example.test')).toMatchObject({ orgUnitPath: '/Support', changePasswordAtNextLogin: true, password: made.password });
    // The write token asks for the write scopes; the read token never does.
    expect(scopes).toContain('https://www.googleapis.com/auth/admin.directory.user https://www.googleapis.com/auth/admin.directory.user.security');
    // Pressed again: Google is read first, so a second account is never made.
    await expect(actions.create(itUser, id, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('already exists');
    // The new account is written into the saved reading at once (Google's own search can lag behind a new account), so
    // nothing is offered any more, without reading Google again.
    const [stored] = await db.query(`SELECT "orgUnitPath", archived FROM google_directory_users WHERE "primaryEmail" = 'robin.actions@example.test'`);
    expect(stored).toEqual({ orgUnitPath: '/Support', archived: false });
    const after = await checks.forChecklist(itUser, 'setup', id);
    expect(after.actions).toEqual({});
    expect(after.user).toMatchObject({ state: 'ACTIVE', orgUnitPath: '/Support' });
    const recorded = await activity('it_onboarding_activity', id);
    // Section 75: History names the Google account's domain.
    expect(recorded).toEqual([{ action: 'CREATE', step: 'GOOGLE_WORKSPACE', result: 'DONE', unit: '/Support', requestId: expect.any(String), domain: 'example.test' }]);
    expect(JSON.stringify(recorded)).not.toContain(made.password);
    // Another company's domain stays by hand.
    const other = await setup('SUPPORT', await member('Elsewhere'), 'robin@bluebird.example.test');
    await expect(actions.create(itUser, other, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('another company');
  });

  it('archives as the manager chose: signs out, removes app passwords and access, then moves to /Leavers', async () => {
    directory.push({ id: 'g-casey', primaryEmail: 'casey.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    appPasswords.set('casey.actions@example.test', [11, 12]); appAccess.set('casey.actions@example.test', ['client-a']);
    const id = await removal(await member('Casey', 'DISPATCHER', 'LEFT'), 'casey.actions@example.test', 'ARCHIVE');
    expect((await checks.forChecklist(itUser, 'removal', id)).actions).toEqual({ close: { email: 'casey.actions@example.test', action: 'ARCHIVE', forward: false } });
    await expect(actions.close(itUser, id, { action: 'SUSPEND' })).rejects.toThrow('chose archive');
    // Archiving itself fails after the safety parts: what worked is said, and Try again repeats none of it.
    refuse = { path: /^PUT /, status: 500 };
    await expect(actions.close(itUser, id, { action: 'ARCHIVE' })).rejects.toThrow('Done in part: signed out everywhere, app passwords removed, app access removed');
    expect(user('casey.actions@example.test')).toMatchObject({ archived: false, orgUnitPath: '/Dispatch' });
    expect(await actions.close(itUser, id, { action: 'ARCHIVE' })).toEqual({ email: 'casey.actions@example.test', done: ['SIGNED_OUT', 'APP_PASSWORDS', 'APP_ACCESS', 'ARCHIVED'], emailDone: 'ARCHIVED', forward: false, skipped: [], recorded: true });
    // Signing out, done on the first try, wasn't repeated.
    expect(writes.filter(write => write.endsWith('casey.actions%40example.test/signOut') || write.endsWith('casey.actions@example.test/signOut'))).toHaveLength(1);
    expect(user('casey.actions@example.test')).toMatchObject({ archived: true, orgUnitPath: '/Leavers' });
    expect(signedOut.has('casey.actions@example.test')).toBe(true);
    expect(appPasswords.get('casey.actions@example.test')).toEqual([]); expect(appAccess.get('casey.actions@example.test')).toEqual([]);
    expect((await activity('it_removal_activity', id)).map(row => row.result)).toEqual(['PARTLY', 'DONE']);
    // The result is in the saved reading at once (no fresh read): nothing more is offered.
    expect((await checks.forChecklist(itUser, 'removal', id)).user).toMatchObject({ state: 'ARCHIVED', orgUnitPath: '/Leavers' });
    expect((await checks.forChecklist(itUser, 'removal', id, true)).actions).toEqual({});
  });

  it('skips a safety part Google refuses, names it with Google’s reason, and still closes the account', async () => {
    directory.push({ id: 'g-new', primaryEmail: 'never.actions@example.test', orgUnitPath: '/Support', suspended: false, archived: false, lastLoginTime: '1970-01-01T00:00:00.000Z' });
    const id = await removal(await member('Never', 'SUPPORT', 'LEFT'), 'never.actions@example.test', 'ARCHIVE');
    // As on staging: Google refused to sign out an account that never signed in.
    refuse = { path: /\/signOut$/, status: 400, reason: 'failedPrecondition' };
    const closed = await actions.close(itUser, id, { action: 'ARCHIVE' });
    expect(closed).toMatchObject({ emailDone: 'ARCHIVED', done: ['APP_PASSWORDS', 'APP_ACCESS', 'ARCHIVED'], skipped: ['signing out everywhere (HTTP_400, failedPrecondition)'] });
    expect(user('never.actions@example.test')).toMatchObject({ archived: true, orgUnitPath: '/Leavers' });
    expect((await activity('it_removal_activity', id))[0]).toMatchObject({ result: 'DONE', skipped: ['SIGNED_OUT'], skippedWhy: ['HTTP_400, failedPrecondition'] });
  });

  it('waits for the last day, offers Delete when the manager chose it, and only signs out and resets a kept email', async () => {
    directory.push({ id: 'g-jo', primaryEmail: 'jo.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const later = await removal(await member('Later', 'DISPATCHER'), 'jo.actions@example.test', 'SUSPEND', `${TODAY} + 5`);
    expect((await checks.forChecklist(itUser, 'removal', later)).actions).toEqual({ waiting: 'SCHEDULED' });
    await expect(actions.close(itUser, later, { action: 'SUSPEND' })).rejects.toThrow('isn’t due');
    const deleting = await removal(await member('Deleting', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'DELETE');
    expect((await checks.forChecklist(itUser, 'removal', deleting)).actions).toEqual({ delete: { email: 'jo.actions@example.test', manager: 'Fictional Staff', moveTo: 'Fictional Staff' } });
    // Handed over to them earlier, it is theirs: Delete is offered. One they only used is someone else's.
    const uses = (handedOver: boolean) => ({ uses: [{ kind: 'EMAIL' as const, value: 'jo.actions@example.test', owner: 'Pat Actions', handedOver }], usedBy: [], handOverToId: null, handOverTo: null });
    const handed = await removal(await member('HandedDel', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'DELETE', TODAY, uses(true));
    expect((await checks.forChecklist(itUser, 'removal', handed)).actions).toMatchObject({ delete: { email: 'jo.actions@example.test' } });
    const borrowed = await removal(await member('BorrowedDel', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'DELETE', TODAY, uses(false));
    expect((await checks.forChecklist(itUser, 'removal', borrowed)).actions).toEqual({ waiting: 'SHARED' });
    // Others here still use it (no hand-over): Delete stays by hand, since it can't be undone after 20 days.
    const sharedDelete = await removal(await member('SharedDel', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'DELETE', TODAY,
      { uses: [], usedBy: [{ kind: 'EMAIL', value: 'jo.actions@example.test', users: ['Pat Actions'] }], handOverToId: null, handOverTo: null });
    expect((await checks.forChecklist(itUser, 'removal', sharedDelete)).actions).toEqual({ waiting: 'SHARED' });
    await expect(actions.remove(itUser, sharedDelete, { confirm: 'jo.actions@example.test' })).rejects.toThrow('still use');
    await expect(actions.remove(itUser, later, { confirm: 'jo.actions@example.test' })).rejects.toThrow('isn’t due');
    const kept = await removal(await member('Kept', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'SUSPEND', TODAY,
      { uses: [], usedBy: [{ kind: 'EMAIL', value: 'jo.actions@example.test', users: ['Pat Actions'] }], handOverToId: '00000000-0000-4000-8000-000000000999', handOverTo: 'Pat Actions' });
    expect((await checks.forChecklist(itUser, 'removal', kept)).actions).toEqual({ reset: { email: 'jo.actions@example.test' } });
    await expect(actions.close(itUser, kept, { action: 'SUSPEND' })).rejects.toThrow('handed over');
    const reset = await actions.reset(itUser, kept);
    expect(user('jo.actions@example.test')).toMatchObject({ suspended: false, orgUnitPath: '/Dispatch', password: reset.password, changePasswordAtNextLogin: true });
    // Never before their last day, even when asked directly.
    const keptLater = await removal(await member('KeptLater', 'DISPATCHER'), 'jo.actions@example.test', 'SUSPEND', `${TODAY} + 5`,
      { uses: [], usedBy: [{ kind: 'EMAIL', value: 'jo.actions@example.test', users: ['Pat Actions'] }], handOverToId: '00000000-0000-4000-8000-000000000999', handOverTo: 'Pat Actions' });
    await expect(actions.reset(itUser, keptLater)).rejects.toThrow('isn’t due');
    // Others used it without a hand-over: it closes as the manager chose (they stop using it).
    const sharedOnly = await removal(await member('Shared', 'DISPATCHER', 'LEFT'), 'jo.actions@example.test', 'SUSPEND', TODAY,
      { uses: [], usedBy: [{ kind: 'EMAIL', value: 'jo.actions@example.test', users: ['Pat Actions'] }], handOverToId: null, handOverTo: null });
    expect((await checks.forChecklist(itUser, 'removal', sharedOnly)).actions).toEqual({ close: { email: 'jo.actions@example.test', action: 'SUSPEND', forward: false } });
  });

  it('deletes only what the manager chose to delete, with the email typed, by Google’s ID, and says so when it is gone already (section 71 part B)', async () => {
    directory.push({ id: 'g-del', primaryEmail: 'del.actions@example.test', orgUnitPath: '/Leavers', suspended: true, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const archiving = await removal(await member('Archiving', 'DISPATCHER', 'LEFT'), 'del.actions@example.test', 'ARCHIVE');
    await expect(actions.remove(itUser, archiving, { confirm: 'del.actions@example.test' })).rejects.toThrow('chose archive');
    const id = await removal(await member('Del', 'DISPATCHER', 'LEFT'), 'del.actions@example.test', 'DELETE');
    await expect(actions.remove(gm, id, { confirm: 'del.actions@example.test' })).rejects.toThrow();
    await expect(actions.remove(itUser, id, { confirm: 'del.actions@example.test.' })).rejects.toThrow('exactly');
    // Google refuses: nothing deleted, and the history says why.
    refuse = { path: new RegExp("^DELETE .*/users/g-del$"), status: 403 };
    await expect(actions.remove(itUser, id, { confirm: 'del.actions@example.test' })).rejects.toThrow('Nothing was changed');
    expect(user('del.actions@example.test')).toBeDefined();
    expect(await actions.remove(itUser, id, { confirm: ' DEL.actions@example.test ' })).toEqual({ email: 'del.actions@example.test', emailDone: 'DELETED', unconfirmed: false, recorded: true });
    expect(user('del.actions@example.test')).toBeUndefined();
    expect(writes).toContain('DELETE /admin/directory/v1/users/g-del');
    expect((await activity('it_removal_activity', id)).map(row => [row.action, row.result, row.from ?? null])).toEqual([['DELETE', 'FAILED', null], ['DELETE', 'DONE', 'SUSPENDED']]);
    // Gone from the saved reading at once, even while Google's reads still show the account (they lag a delete by a minute or so).
    directory.push({ id: 'g-del', primaryEmail: 'del.actions@example.test', orgUnitPath: '/Leavers', suspended: true, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const after = await checks.forChecklist(itUser, 'removal', id);
    expect(after.user).toBeNull();
    expect(after.lines.GOOGLE_WORKSPACE).toMatchObject({ state: 'NOT_FOUND', expected: 'NOT_FOUND' });
    directory.splice(directory.findIndex(entry => entry.id === 'g-del'), 1);
    // Try again finds nothing to delete.
    await expect(actions.remove(itUser, id, { confirm: 'del.actions@example.test' })).rejects.toThrow('isn’t in Google');
    // An email that is only another account's alias never deletes that account.
    directory.push({ id: 'g-owner', primaryEmail: 'owner.actions@example.test', aliases: ['alias.actions@example.test'], orgUnitPath: '/Leavers', suspended: true, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' } as never);
    const alias = await removal(await member('Alias', 'DISPATCHER', 'LEFT'), 'alias.actions@example.test', 'DELETE');
    await expect(actions.remove(itUser, alias, { confirm: 'alias.actions@example.test' })).rejects.toThrow('alias of another');
    expect(user('owner.actions@example.test')).toBeDefined();
  });

  it('offers no move and refuses one without GOOGLE_DRIVE_TRANSFER: the files go with the account (the user’s decision, Dec 15)', async () => {
    await db.query(`DELETE FROM login_attempts`);
    directory.push({ id: 'g-boss', primaryEmail: 'actions.admin@example.test', orgUnitPath: '/', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    directory.push({ id: 'g-nomove', primaryEmail: 'keepnone.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const id = await removal(await member('Nomove', 'DISPATCHER', 'LEFT'), 'keepnone.actions@example.test', 'DELETE');
    config.set('GOOGLE_DRIVE_TRANSFER', false);
    try {
      expect((await checks.forChecklist(itUser, 'removal', id)).actions).toEqual({ delete: { email: 'keepnone.actions@example.test', manager: 'Fictional Staff', moveTo: null } });
      await expect(actions.remove(itUser, id, { confirm: 'keepnone.actions@example.test', files: 'MOVE' })).rejects.toThrow('isn’t set up here');
      expect(user('keepnone.actions@example.test')).toMatchObject({ suspended: false, orgUnitPath: '/Dispatch' });
      expect(signedOut.has('keepnone.actions@example.test')).toBe(false);
      expect(await actions.remove(itUser, id, { confirm: 'keepnone.actions@example.test', files: 'DELETE' })).toMatchObject({ emailDone: 'DELETED' });
      expect(user('keepnone.actions@example.test')).toBeUndefined();
    } finally { config.set('GOOGLE_DRIVE_TRANSFER', true); directory.splice(directory.findIndex(entry => entry.id === 'g-boss'), 1); }
  });

  it('moves the Drive files to the manager first: suspends now, waits for Google, then Delete now; a failed transfer deletes nothing (section 71 part B, slice 3)', async () => {
    await db.query(`DELETE FROM login_attempts`); // the actions' hourly limit, per person
    directory.push({ id: 'g-boss', primaryEmail: 'actions.admin@example.test', orgUnitPath: '/', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    directory.push({ id: 'g-mov', primaryEmail: 'mov.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const id = await removal(await member('Mov', 'DISPATCHER', 'LEFT'), 'mov.actions@example.test', 'DELETE');
    expect((await checks.forChecklist(itUser, 'removal', id)).actions).toEqual({ delete: { email: 'mov.actions@example.test', manager: 'Fictional Staff', moveTo: 'Fictional Staff' } });
    const moved = await actions.remove(itUser, id, { confirm: 'mov.actions@example.test', files: 'MOVE' });
    expect(moved).toMatchObject({ emailDone: 'SUSPENDED', moving: true, to: 'Fictional Staff', skipped: [] });
    expect(user('mov.actions@example.test')).toMatchObject({ suspended: true, orgUnitPath: '/Leavers' });
    expect(signedOut.has('mov.actions@example.test')).toBe(true);
    const followUp = async () => (await db.query(`SELECT kind, "transferId", "transferStatus", "doneAt" IS NOT NULL AS done, "cancelledAt" IS NOT NULL AS cancelled FROM removal_follow_ups WHERE "removalId" = $1`, [id]))[0];
    expect(await followUp()).toEqual({ kind: 'DELETE_NOW', transferId: 't1', transferStatus: 'RUNNING', done: false, cancelled: false });
    // Never started twice, never deleted while Google is moving the files.
    await expect(actions.remove(itUser, id, { confirm: 'mov.actions@example.test', files: 'MOVE' })).rejects.toThrow();
    await expect(actions.deleteNow(itUser, id, { confirm: 'mov.actions@example.test' })).rejects.toThrow('still moving');
    // Nor by a plain Delete (a step left open), nor ticked by hand while Google is moving the files.
    expect((await checks.forChecklist(itUser, 'removal', id)).actions).toEqual({ waiting: 'MOVING' });
    await expect(actions.remove(itUser, id, { confirm: 'mov.actions@example.test', files: 'DELETE' })).rejects.toThrow('use Delete now');
    const [row] = await db.query(`SELECT id, version FROM removal_follow_ups WHERE "removalId" = $1`, [id]);
    await expect(db.transaction(em => markFollowUpDone(em, id, row.id, row.version, itUser.id))).rejects.toThrow('still moving');
    // A check Google refuses leaves the transfer running and shows on System health, until one answers.
    const check = async () => { await trackJob(db, 'GOOGLE_TRANSFERS', () => actions.checkTransfers()); return (await db.query(`SELECT "failureCode", "lastFailedAt" IS NOT NULL AND ("lastOkAt" IS NULL OR "lastFailedAt" > "lastOkAt") AS failing FROM job_runs WHERE job = 'GOOGLE_TRANSFERS'`))[0]; };
    transfers.delete('t1');
    expect(await check()).toEqual({ failureCode: 'HTTP_404', failing: true });
    expect((await followUp()).transferStatus).toBe('RUNNING');
    transfers.set('t1', 'inProgress');
    expect((await check()).failing).toBe(false);
    expect(await actions.checkTransfers()).toBe(0);
    transfers.set('t1', 'completed');
    expect(await actions.checkTransfers()).toBe(1);
    expect((await followUp()).transferStatus).toBe('DONE');
    expect((await activity('it_removal_activity', id)).map(row => [row.action, row.result])).toEqual([['MOVE_FILES', 'DONE'], ['TRANSFER', 'DONE']]);
    await expect(actions.deleteNow(itUser, id, { confirm: 'mov.actions@example.test.' })).rejects.toThrow('exactly');
    const after = await actions.deleteNow(itUser, id, { confirm: 'mov.actions@example.test' });
    expect(after).toEqual([expect.objectContaining({ kind: 'DELETE_NOW', transferStatus: 'DONE', transferToName: 'Fictional Staff', doneAt: expect.anything() })]);
    expect(user('mov.actions@example.test')).toBeUndefined();
    expect((await db.query(`SELECT "emailDone" FROM it_removal_requests WHERE id = $1`, [id]))[0].emailDone).toBe('DELETED');
    expect((await activity('it_removal_activity', id)).at(-1)).toMatchObject({ action: 'DELETE', result: 'DONE', files: 'MOVED' });

    // A transfer Google reports failed: nothing deleted; Try again, then delete without the files when IT chooses.
    directory.push({ id: 'g-fail', primaryEmail: 'fail.actions@example.test', orgUnitPath: '/Leavers', suspended: true, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const failing = await removal(await member('Fail', 'DISPATCHER', 'LEFT'), 'fail.actions@example.test', 'DELETE');
    await actions.remove(itUser, failing, { confirm: 'fail.actions@example.test', files: 'MOVE' });
    transfers.set('t2', 'failed'); await actions.checkTransfers();
    await expect(actions.deleteNow(itUser, failing, { confirm: 'fail.actions@example.test' })).rejects.toThrow('transfer failed');
    expect((await actions.retryTransfer(itUser, failing))[0]).toMatchObject({ transferStatus: 'RUNNING', transferStarted: true });
    await expect(actions.retryTransfer(itUser, failing)).rejects.toThrow('Only a failed transfer');
    transfers.set('t3', 'failed'); await actions.checkTransfers();
    await actions.deleteNow(itUser, failing, { confirm: 'fail.actions@example.test', withoutFiles: true });
    expect(user('fail.actions@example.test')).toBeUndefined();
    expect((await db.query(`SELECT "emailDone" FROM it_removal_requests WHERE id = $1`, [failing]))[0].emailDone).toBe('DELETED');
    expect((await activity('it_removal_activity', failing)).at(-1)).toMatchObject({ action: 'DELETE', files: 'DELETED', from: 'SUSPENDED' });

    // They came back while Google was moving the files: Delete now is cancelled and nothing can be deleted.
    directory.push({ id: 'g-back', primaryEmail: 'back.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const back = await removal(await member('Back', 'DISPATCHER', 'LEFT'), 'back.actions@example.test', 'DELETE');
    await actions.remove(itUser, back, { confirm: 'back.actions@example.test', files: 'MOVE' });
    await followUpsOnReturn(db.manager, back, itUser.id);
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "cancelledAt" = now(), "reversedAt" = now() WHERE id = $1`, [back]);
    expect((await db.query(`SELECT "cancelledAt" IS NOT NULL AS cancelled FROM removal_follow_ups WHERE "removalId" = $1`, [back]))[0].cancelled).toBe(true);
    await expect(actions.deleteNow(itUser, back, { confirm: 'back.actions@example.test' })).rejects.toThrow('They’re back');
    expect(user('back.actions@example.test')).toBeDefined();
    await db.query(`DELETE FROM login_attempts`);
  });

  it('says Google didn’t confirm a create it couldn’t read back, and still shows the password', async () => {
    const id = await setup('SUPPORT', await member('Unsure'), 'unsure.actions@example.test');
    // Google answers with a server error and never shows the account: nobody can say whether it was made.
    refuse = { path: /^POST \/admin\/directory\/v1\/users$/, status: 500 };
    const made = await actions.create(itUser, id, { givenName: 'Robin', familyName: 'Actions' });
    expect(made).toMatchObject({ email: 'unsure.actions@example.test', unconfirmed: true, password: expect.any(String) });
    expect((await activity('it_onboarding_activity', id))[0]).toMatchObject({ action: 'CREATE', result: 'UNKNOWN' });
  }, 30000);

  it('leaves a handed-over email active after its new password', async () => {
    expect(user('jo.actions@example.test')?.suspended).toBe(false);
  });

  it('restores someone coming back to their unit, and says when the account was deleted', async () => {
    directory.push({ id: 'g-lee', primaryEmail: 'lee.actions@example.test', orgUnitPath: '/Leavers', suspended: false, archived: true, lastLoginTime: '2026-10-01T10:00:00.000Z' });
    const id = await setup('REHIRE', await member('Lee', 'DISPATCHER'), 'lee.actions@example.test');
    expect((await checks.forChecklist(itUser, 'setup', id)).actions).toEqual({ restore: { email: 'lee.actions@example.test', unit: '/Dispatch' } });
    const restored = await actions.restore(itUser, id);
    // Pressed again: already active, so the password they were given stands.
    await expect(actions.restore(itUser, id)).rejects.toThrow('already active');
    expect(user('lee.actions@example.test')).toMatchObject({ archived: false, suspended: false, orgUnitPath: '/Dispatch', password: restored.password, changePasswordAtNextLogin: true });
    expect((await activity('it_onboarding_activity', id))[0]).toMatchObject({ action: 'RESTORE', result: 'DONE', from: 'ARCHIVED' });
    const gone = await setup('REHIRE', await member('Gone', 'DISPATCHER'), 'gone.actions@example.test');
    await expect(actions.restore(itUser, gone)).rejects.toThrow('Recently deleted');
    // Google refusing (no license) changes nothing and is recorded with its safe code.
    directory.push({ id: 'g-kim', primaryEmail: 'kim.actions@example.test', orgUnitPath: '/Leavers', suspended: true, archived: false, lastLoginTime: '2026-10-01T10:00:00.000Z' });
    const noLicense = await setup('REHIRE', await member('Kim', 'DISPATCHER'), 'kim.actions@example.test');
    refuse = { path: /^PUT /, status: 412 };
    await expect(actions.restore(itUser, noLicense)).rejects.toThrow('no license');
    expect(user('kim.actions@example.test')).toMatchObject({ suspended: true });
    expect((await activity('it_onboarding_activity', noLicense))[0]).toMatchObject({ action: 'RESTORE', result: 'FAILED', code: 'HTTP_412' });
  });

  it('never creates an email that is to be restored, never suspends an archived account, and gives the emergency administrator no buttons', async () => {
    // A rehire chose to restore an email that IT deleted: Google doesn't have it, and creating it would lose the deleted account.
    const restoring = await setup('REHIRE', await member('Deleted', 'DISPATCHER'), 'deleted.actions@example.test', ['GOOGLE_WORKSPACE']);
    expect((await checks.forChecklist(itUser, 'setup', restoring)).actions).toEqual({ waiting: 'DELETED' });
    await expect(actions.create(itUser, restoring, { givenName: 'Robin', familyName: 'Actions' })).rejects.toThrow('to be restored');
    expect(user('deleted.actions@example.test')).toBeUndefined();
    // A rehire given a new email is created as usual.
    const fresh = await setup('REHIRE', await member('Fresh', 'DISPATCHER'), 'fresh.actions@example.test');
    expect((await checks.forChecklist(itUser, 'setup', fresh)).actions).toMatchObject({ create: { email: 'fresh.actions@example.test', unit: '/Dispatch' } });
    // Already archived although the manager chose Suspend: closed either way, so nothing is offered and nothing is suspended on top.
    directory.push({ id: 'g-ash', primaryEmail: 'ash.actions@example.test', orgUnitPath: '/Leavers', suspended: false, archived: true, lastLoginTime: '2026-10-01T10:00:00.000Z' });
    const archived = await removal(await member('Ash', 'DISPATCHER', 'LEFT'), 'ash.actions@example.test', 'SUSPEND');
    expect((await checks.forChecklist(itUser, 'removal', archived)).actions).toEqual({});
    expect(await actions.close(itUser, archived, { action: 'SUSPEND' })).toMatchObject({ emailDone: 'ARCHIVED' });
    expect(user('ash.actions@example.test')).toMatchObject({ archived: true, suspended: false });
    // The emergency administrator: AuthGuard refuses these routes, so no buttons are offered.
    const emergency = { ...admin, emergency: true } as User;
    expect((await checks.forChecklist(emergency, 'setup', fresh)).actions).toBeUndefined();
  });

  it('takes Google’s 403 for an unknown user as no such user, after searching for it', async () => {
    unknownAs403 = true;
    try {
      const id = await setup('SUPPORT', await member('Unknown'), 'unknown.actions@example.test');
      const check = await checks.forChecklist(itUser, 'setup', id, true);
      expect(check).toMatchObject({ reachable: true, user: null });
      expect(check.actions).toMatchObject({ create: { email: 'unknown.actions@example.test' } });
      // A user that exists is still found when the single read is refused.
      directory.push({ id: 'g-known', primaryEmail: 'known.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
      refuse = { path: /^GET \/admin\/directory\/v1\/users\/known/, status: 403 };
      const known = await setup('SUPPORT', await member('Known'), 'known.actions@example.test');
      expect((await checks.forChecklist(itUser, 'setup', known, true)).user).toMatchObject({ primaryEmail: 'known.actions@example.test', state: 'ACTIVE' });
    } finally { unknownAs403 = false; }
  });

  it('adds a dispatcher to and removes a leaver from the Dispatch group, as its Manager only (section 83)', async () => {
    const group = (email: string) => groupRoles.get(email);
    const { version } = await checks.settings(admin);
    await checks.update(admin, { version, checksOn: true, dispatchGroup: 'dispatch@example.test' });
    await db.query(`UPDATE google_settings SET "groupReadAt" = now() WHERE id = 1`);
    directory.push({ id: 'g-dana', primaryEmail: 'dana.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const hire = await setup('REHIRE', await member('Dana', 'DISPATCHER'), 'dana.actions@example.test');
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [hire]);
    // Not tested yet: no button, and pressing one is refused.
    expect((await checks.forChecklist(itUser, 'setup', hire, true)).actions?.group).toBeUndefined();
    await expect(actions.group(itUser, 'setup', hire, { action: 'ADD' })).rejects.toThrow('aren’t set up');
    // Test connection: not a Manager (only a member) clears the pass; a Manager passes, read only.
    groupRoles.set('actions@project.iam.gserviceaccount.example.test', 'MEMBER');
    expect((await checks.test(admin)).steps.at(-1)).toEqual({ key: 'MANAGE_GROUP', ok: false, code: 'NOT_MANAGER' });
    expect((await checks.settings(admin)).actions?.groupManagePassedAt).toBeNull();
    groupRoles.set('actions@project.iam.gserviceaccount.example.test', 'MANAGER');
    const before = writes.length;
    expect((await checks.test(admin)).steps.at(-1)).toEqual({ key: 'MANAGE_GROUP', ok: true });
    expect(writes.length).toBe(before);
    expect((await checks.settings(admin)).actions?.groupManagePassedAt).toEqual(expect.any(Date));
    // A dispatcher's setup offers Add, adds as a member only, with the group token, and records it.
    expect((await checks.forChecklist(itUser, 'setup', hire, true)).actions?.group).toEqual({ email: 'dana.actions@example.test', group: 'dispatch@example.test', action: 'ADD', back: true });
    await expect(actions.group(itUser, 'setup', hire, { action: 'REMOVE' })).rejects.toThrow('A setup adds');
    expect(await actions.group(itUser, 'setup', hire, { action: 'ADD' })).toMatchObject({ done: 'ADDED', already: false, unconfirmed: false, recorded: true });
    expect(group('dana.actions@example.test')).toBe('MEMBER');
    expect(scopes).toContain('https://www.googleapis.com/auth/cloud-identity.groups');
    expect((await db.query(`SELECT email FROM google_group_members WHERE "connectionId" IS NULL AND email = 'dana.actions@example.test'`))).toHaveLength(1);
    expect((await activity('it_onboarding_activity', hire)).at(-1)).toMatchObject({ action: 'GROUP_ADD', step: 'DISPATCH_GROUP', result: 'DONE', group: 'dispatch@example.test', already: false, domain: 'example.test' });
    // Pressed again: Google already has them, so nothing changes there.
    expect(await actions.group(itUser, 'setup', hire, { action: 'ADD' })).toMatchObject({ done: 'ADDED', already: true });
    // A support is never added.
    directory.push({ id: 'g-sam', primaryEmail: 'sam.actions@example.test', orgUnitPath: '/Support', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const support = await setup('SUPPORT', await member('Sam'), 'sam.actions@example.test');
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [support]);
    expect((await checks.forChecklist(itUser, 'setup', support, true)).actions?.group).toBeUndefined();
    await expect(actions.group(itUser, 'setup', support, { action: 'ADD' })).rejects.toThrow('Only dispatchers');
    // A leaver: Remove, and Archive's tick removes them in the same step.
    const leave = await removal(await member('Dana2', 'DISPATCHER', 'LEFT'), 'dana.actions@example.test', 'ARCHIVE');
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [leave]);
    expect((await checks.forChecklist(itUser, 'removal', leave, true)).actions).toMatchObject({ group: { action: 'REMOVE' }, groupAlso: { group: 'dispatch@example.test' }, close: { action: 'ARCHIVE' } });
    expect((await actions.close(itUser, leave, { action: 'ARCHIVE', group: true })).group).toEqual({ done: 'REMOVED', already: false, unconfirmed: false });
    expect(group('dana.actions@example.test')).toBeUndefined();
    expect((await activity('it_removal_activity', leave)).map(row => row.action)).toEqual(['ARCHIVE', 'GROUP_REMOVE']);
    // A manager of the group is never removed; a refusal saying the workspace isn't a Manager hides the buttons.
    groupRoles.set('lead.actions@example.test', 'MANAGER');
    directory.push({ id: 'g-lead', primaryEmail: 'lead.actions@example.test', orgUnitPath: '/Dispatch', suspended: false, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const lead = await removal(await member('Lead', 'DISPATCHER', 'LEFT'), 'lead.actions@example.test', 'ARCHIVE');
    await db.query(`INSERT INTO it_removal_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [lead]);
    await expect(actions.group(itUser, 'removal', lead, { action: 'REMOVE' })).rejects.toThrow('manages this group');
    groupRoles.set('lead.actions@example.test', 'MEMBER');
    refuse = { path: /^DELETE \/v1\//, status: 403 };
    await expect(actions.group(itUser, 'removal', lead, { action: 'REMOVE' })).rejects.toThrow('isn’t a Manager');
    expect((await checks.settings(admin)).actions?.groupManagePassedAt).toBeNull();
    expect((await activity('it_removal_activity', lead)).at(-1)).toMatchObject({ action: 'GROUP_REMOVE', result: 'FAILED', code: 'HTTP_403' });
    expect(group('lead.actions@example.test')).toBe('MEMBER');
    // A suspended account is never added, even when pressed straight through the route.
    const { version: again } = await checks.settings(admin);
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = now() WHERE id = 1`);
    directory.push({ id: 'g-pat', primaryEmail: 'pat.actions@example.test', orgUnitPath: '/Dispatch', suspended: true, archived: false, lastLoginTime: '2026-12-01T10:00:00.000Z' });
    const pat = await setup('REHIRE', await member('Pat', 'DISPATCHER'), 'pat.actions@example.test');
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId", key) VALUES ($1, 'DISPATCH_GROUP')`, [pat]);
    await expect(actions.group(itUser, 'setup', pat, { action: 'ADD' })).rejects.toThrow('isn’t active');
    expect(group('pat.actions@example.test')).toBeUndefined();
    expect(again).toEqual(expect.any(Number));
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = NULL WHERE id = 1`);
  });

  it('refuses a rollback once actions were turned on', async () => {
    const latest = async () => (await db.query('SELECT name FROM migrations ORDER BY id DESC LIMIT 1'))[0].name;
    // GoogleGroupManage refuses while a Manager test has passed (section 83).
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = now() WHERE id = 1`);
    await undoTo(db, 'GoogleGroupManage1793850000000');
    expect(await latest()).toBe('GoogleGroupManage1793850000000');
    await expect(db.undoLastMigration()).rejects.toThrow('Dispatch group Manager test');
    await db.query(`UPDATE google_settings SET "groupManagePassedAt" = NULL WHERE id = 1`);
    // DeleteNowFollowUps and RemovalFollowUps refuse while follow-ups are recorded (this file's Drive transfers).
    await expect(undoTo(db, 'GoogleActions1793670000000')).rejects.toThrow('Delete now follow-up');
    await db.query(`DELETE FROM removal_follow_ups WHERE "removalId" IN (SELECT id FROM it_removal_requests WHERE "memberId" IN (SELECT id FROM dispatch_members WHERE "lastName" = 'Actions'))`);
    await undoTo(db, 'GoogleActions1793670000000'); // every newer migration, with nothing recorded
    try {
      expect(await latest()).toBe('GoogleActions1793670000000');
      await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    } finally { await db.runMigrations(); }
  });
});
