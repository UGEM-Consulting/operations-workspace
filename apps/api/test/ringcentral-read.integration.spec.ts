import { randomBytes } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpException, Logger, NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { MfaService } from '../src/modules/auth/mfa.service';
import { RingCentralAccounts } from '../src/modules/ringcentral/ringcentral-accounts';
import { RingCentralConnectionsModule, RingCentralConnectionsService } from '../src/modules/ringcentral/ringcentral-connections';
import { RingCentralReadService } from '../src/modules/ringcentral/ringcentral-read';
import { Role, type User } from '../src/modules/users/user.entity';
import { connectRcAccount, RC_ACCOUNT as HOME, RC_KEY, removeRcAccount } from './rc-account';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

// Section 85, slice 2: the read and the checklist lines against a local fake of RingCentral, in a dedicated *_test database.
// Fictional people, example.test addresses and 555-01xx numbers only.
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
interface FakeUser { id: number; ext: string; name: string; email: string; status: string; numbers: string[] }

integration('RingCentral read and checklist lines (disposable PostgreSQL)', () => {
  let db: DataSource, server: Server, checks: RingCentralReadService, accounts: RingCentralAccounts, connections: RingCentralConnectionsService, close: () => Promise<void>;
  let people: FakeUser[] = [], tokenStatus = 200, apiStatus = 200, numbersStatus = 200, hang = false;
  /** The numbers as they were when the listing started, when a test sets them. */
  let numbersAsListed: FakeUser[] | null = null;
  let whileListing: (() => Promise<unknown>) | null = null;
  const asked: string[] = [], warnings: string[] = [];
  const admin = { id: '', role: Role.SYSTEM_ADMIN } as User, itUser = { id: '', role: Role.IT_SPECIALIST } as User, gm = { id: '', role: Role.GENERAL_MANAGER } as User;
  const send = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const record = (user: FakeUser) => ({ id: user.id, extensionNumber: user.ext, name: user.name, type: 'User', status: user.status, contact: { email: user.email, mobilePhone: '+15550100199', businessAddress: { street: '1 Fictional Way' } } });
  const page = (records: unknown[]) => ({ records, paging: { totalPages: 1 } });
  const listings = () => asked.filter(path => path.startsWith('/restapi/v2/')).length;

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation((message: unknown) => { warnings.push(String(message)); });
    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://fake');
      asked.push(url.pathname);
      if (url.pathname === '/restapi/oauth/token') return tokenStatus === 200 ? send(res, 200, { access_token: 'fake-token', expires_in: 3600 }) : send(res, tokenStatus, {});
      if (hang) return;
      if (apiStatus !== 200) return send(res, apiStatus, { message: 'for alex.kim@example.test' });
      if (url.pathname === '/restapi/v1.0/account/~/extension') {
        const email = url.searchParams.get('email');
        const listed = people.filter(user => !email || user.email === email).map(record), hook = email ? null : whileListing;
        if (hook) whileListing = null;
        return void (hook ? hook() : Promise.resolve()).then(() => send(res, 200, page(listed)));
      }
      if (url.pathname === '/restapi/v2/accounts/~/phone-numbers' && numbersStatus !== 200) return send(res, numbersStatus, {});
      if (url.pathname === '/restapi/v2/accounts/~/phone-numbers') return send(res, 200, page((numbersAsListed ?? people).flatMap(user => user.numbers.map(phoneNumber => ({ phoneNumber, usageType: 'DirectNumber', extension: { id: user.id } })))));
      const one = url.pathname.match(/^\/restapi\/v1\.0\/account\/~\/extension\/(\d+)(\/phone-number)?$/), user = people.find(person => String(person.id) === one?.[1]);
      if (!user) return send(res, 404, {});
      return send(res, 200, one![2] ? page(user.numbers.map(phoneNumber => ({ phoneNumber, usageType: 'DirectNumber' }))) : record(user));
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000',
      SESSION_SECRET: randomBytes(32).toString('hex'), BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600,
      // The main company's domain, set with Google's sign-in client (nothing calls Google here).
      GOOGLE_WORKSPACE_DOMAIN: 'example.test', GOOGLE_OAUTH_CLIENT_ID: 'fake-client-1234', GOOGLE_OAUTH_CLIENT_SECRET: 'fake-secret-5678', GOOGLE_OIDC_BASE: 'http://127.0.0.1:9',
      RINGCENTRAL_KEYS_ENCRYPTION_KEY: RC_KEY, RINGCENTRAL_API_BASE: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Dedicated _test database required');
    db = await new DataSource(databaseOptions(env)).initialize(); await db.runMigrations();
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), RingCentralConnectionsModule] })
      .overrideProvider(MfaService).useValue({}).compile();
    const app = module.createNestApplication(); await app.init();
    checks = app.get(RingCentralReadService); accounts = app.get(RingCentralAccounts); connections = app.get(RingCentralConnectionsService);
    close = async () => { await app.close(); };
    const staff = async (email: string, role: string) => (await db.query(`SELECT id FROM users WHERE lower(email) = $1`, [email]))[0]?.id
      ?? (await db.query(`INSERT INTO users ("firstName","lastName",email,role,status,"passwordHash") VALUES ('Fictional','Staff',$1,$2,'ACTIVE','x') RETURNING id`, [email, role]))[0].id;
    admin.id = await staff('rcread.admin@example.test', 'SYSTEM_ADMIN'); itUser.id = await staff('rcread.it@example.test', 'IT_SPECIALIST'); gm.id = await staff('rcread.gm@example.test', 'GENERAL_MANAGER');
  }, 60000);
  const clear = async () => {
    const ours = `SELECT id FROM dispatch_members WHERE "lastName" = 'Rcread'`;
    for (const kind of ['onboarding', 'removal', 'leave']) await db.query(`DELETE FROM it_${kind}_tasks WHERE "requestId" IN (SELECT id FROM it_${kind}_requests WHERE "memberId" IN (${ours}))`);
    await db.query(`DELETE FROM it_onboarding_requests WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM it_removal_requests WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM it_leave_requests WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM member_leaves WHERE "memberId" IN (${ours})`);
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" IN (${ours})`); await db.query(`DELETE FROM dispatch_members WHERE "lastName" = 'Rcread'`);
    for (const table of ['rc_directory_users', 'rc_numbers', 'rc_known']) await db.query(`DELETE FROM ${table}`);
  };
  afterAll(async () => {
    await clear().catch(() => undefined); if (db) await removeRcAccount(db, 'example.test').catch(() => undefined);
    await db?.query(`UPDATE users SET status = 'INACTIVE' WHERE email LIKE 'rcread.%@example.test'`).catch(() => undefined);
    await close?.(); await db?.destroy(); server?.closeAllConnections(); await new Promise(done => server?.close(done)); jest.restoreAllMocks();
  });
  beforeEach(async () => {
    await clear(); await db.query(`DELETE FROM login_attempts`);
    await connectRcAccount(db, 'Aspen Rcread', 'example.test');
    tokenStatus = 200; apiStatus = 200; numbersStatus = 200; numbersAsListed = null; hang = false; whileListing = null; asked.length = 0; warnings.length = 0;
    people = [{ id: 101, ext: '214', name: 'Alex Kim', email: 'alex.kim@example.test', status: 'Enabled', numbers: ['+15550100142'] },
      { id: 102, ext: '231', name: 'Casey Hart', email: 'casey.hart@example.test', status: 'Enabled', numbers: ['+15550100177'] }];
  });
  const member = async (first: string, status = 'ACTIVE') => (await db.query(`INSERT INTO dispatch_members ("firstName","lastName",status,position,"joinedAt"${status === 'LEFT' ? ',"leftAt"' : ''}) VALUES ($1,'Rcread',$2,'DISPATCHER',now() - interval '90 days'${status === 'LEFT' ? ', now()' : ''}) RETURNING id`, [first, status]))[0].id as string;
  const setup = async (over: { name?: string; number?: string | null; extension?: string | null; email?: string | null; status?: string } = {}) => {
    const { number = '(555) 010-0142', extension = '214', email = 'alex.kim@example.test', status = 'COMPLETED' } = over;
    const id = (await db.query(`INSERT INTO it_onboarding_requests (purpose,"memberId","managerId","requestedBy",profile,"assignedRingCentralPhoneNumber","ringCentralExtension","companyEmail") VALUES ('RESTORE',$1,$2,$2,'{}',$3,$4,$5) RETURNING id`, [await member(over.name ?? 'Alex'), admin.id, number, extension, email]))[0].id as string;
    await db.query(`INSERT INTO it_onboarding_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL',$2)`, [id, status]);
    return id;
  };
  const removal = async (over: { status?: string; shared?: object; number?: string | null } = {}) => {
    const memberId = await member('Casey', 'LEFT');
    const id = (await db.query(`INSERT INTO it_removal_requests ("memberId","managerId","createdBy",profile,"emailAfter","dueOn") VALUES ($1,$2,$2,$3,'SUSPEND',current_date) RETURNING id`,
      [memberId, admin.id, JSON.stringify({ displayName: 'Casey Rcread', companyEmail: 'casey.hart@example.test', ringCentralNumber: over.number === undefined ? '555-010-0177' : over.number, ringCentralExtension: '231', ...(over.shared ? { shared: over.shared } : {}) })]))[0].id as string;
    await db.query(`INSERT INTO it_removal_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL',$2)`, [id, over.status ?? 'COMPLETED']);
    return id;
  };

  /** The account's row, and a full read of it as it is now. */
  const row = async () => (await db.query(`SELECT * FROM rc_connections WHERE id = $1`, [HOME]))[0];
  const read = async () => checks.read((await accounts.one(HOME))!);
  const switchChecks = async (checksOn: boolean) => connections.update(admin, HOME, { version: (await row()).version, checksOn });

  it('reads the whole account and keeps only the allowlisted fields', async () => {
    expect(await read()).toBe(true);
    const users = await db.query(`SELECT * FROM rc_directory_users ORDER BY id`), numbers = await db.query(`SELECT * FROM rc_numbers ORDER BY "numberKey"`);
    expect(users.map((row: { id: string }) => row.id)).toEqual(['101', '102']);
    expect(numbers.map((row: { numberKey: string; userId: string }) => [row.numberKey, row.userId])).toEqual([['5550100142', '101'], ['5550100177', '102']]);
    expect(JSON.stringify([users, numbers, await row()])).not.toMatch(/5550100199|Fictional Way/);
    expect(await row()).toMatchObject({ lastReadUsers: 2, lastReadNumbers: 2, lastFailureCode: null });
    // Someone gone from RingCentral goes from the copy with the next read.
    people.pop();
    await read();
    expect(await db.query(`SELECT id FROM rc_directory_users`)).toEqual([{ id: '101' }]);
    expect(await db.query(`SELECT "numberKey" FROM rc_numbers`)).toEqual([{ numberKey: '5550100142' }]);
  });

  it('one instance reads at a time, and nothing is saved once the checks go off', async () => {
    await db.query(`UPDATE rc_connections SET "readingUntil" = now() + interval '5 minutes' WHERE id = '${HOME}'`);
    expect(await read()).toBe(false);
    expect(asked).toEqual([]);
    await db.query(`UPDATE rc_connections SET "readingUntil" = NULL WHERE id = '${HOME}'`);
    whileListing = () => switchChecks(false);
    expect(await read()).toBe(false);
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(0);
    expect((await row()).lastGoodReadAt).toBeNull();
  });

  it('a full read never replaces a person a checklist read after it started', async () => {
    const id = await removal();
    // The listing has Casey enabled; while it is on its way IT disables the user and the checklist reads them.
    whileListing = async () => { people = people.map(user => user.id === 102 ? { ...user, status: 'Disabled', numbers: ['+15550100188'] } : user); await checks.forChecklist(itUser, 'removal', id, true).catch(() => undefined); };
    await db.query(`INSERT INTO rc_directory_users VALUES ('102','231','Casey Hart','casey.hart@example.test','Enabled','User',now() - interval '1 hour','${HOME}')`);
    await db.query(`INSERT INTO rc_numbers VALUES ('5550100177','DirectNumber','102',now() - interval '1 hour','${HOME}')`);
    await db.query(`UPDATE rc_connections SET "lastReadAt" = now(), "lastGoodReadAt" = now() WHERE id = '${HOME}'`);
    numbersAsListed = people;
    await read();
    expect((await db.query(`SELECT status FROM rc_directory_users WHERE id = '102'`))[0].status).toBe('Disabled');
    // The listing's older numbers don't come back either: the number IT moved off them stays off.
    expect(await db.query(`SELECT "numberKey" FROM rc_numbers WHERE "userId" = '102'`)).toEqual([{ numberKey: '5550100188' }]);
  });

  it('empties the copy when the checks go off, and after 30 days without a good read', async () => {
    await read();
    await switchChecks(false);
    expect((await db.query(`SELECT (SELECT count(*) FROM rc_directory_users)::integer + (SELECT count(*) FROM rc_numbers)::integer AS n`))[0].n).toBe(0);
    expect(await row()).toMatchObject({ lastReadAt: null, lastGoodReadAt: null });
    await switchChecks(true);
    await read(); asked.length = 0;
    const night = new Date(Date.now() + 29 * 86_400_000); night.setUTCHours(8, 0, 0, 0);
    await checks.tick(night);
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(2);
    await checks.tick(new Date(night.getTime() + 2 * 86_400_000));
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(0);
    expect(asked).toEqual([]);
  });

  it('clears the rows of a connection whose checks are off, and any with none, at the next timer', async () => {
    const left = async () => (await db.query(`SELECT (SELECT count(*) FROM rc_directory_users)::integer + (SELECT count(*) FROM rc_numbers)::integer AS n`))[0].n as number;
    const night = new Date(); night.setUTCHours(8, 0, 0, 0);
    await read(); await db.query(`INSERT INTO rc_directory_users (id, status, type, "readAt") VALUES ('101','Enabled','User',now())`); expect(await left()).toBe(5);
    // The main company's from before it was taken out.
    await checks.tick(night); expect(await left()).toBe(4);
    await db.query(`UPDATE rc_connections SET "checksOn" = false WHERE id = '${HOME}'`);
    await checks.tick(night); expect(await left()).toBe(0);
  });

  it('reads hourly in business hours, 15 minutes after a failure, and pauses once the JWT is refused', async () => {
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), noon = new Date(`${day}T16:00:00Z`), later = (minutes: number) => new Date(noon.getTime() + minutes * 60_000);
    const lastRead = (at: Date) => db.query(`UPDATE rc_connections SET "lastReadAt" = $1 WHERE id = '${HOME}'`, [at]);
    await checks.tick(new Date(`${day}T05:00:00Z`)); expect(listings()).toBe(0);
    await checks.tick(noon); expect(listings()).toBe(1);
    await lastRead(noon); await checks.tick(later(59)); expect(listings()).toBe(1);
    await checks.tick(later(61)); expect(listings()).toBe(2);
    apiStatus = 503; await lastRead(noon); await checks.tick(later(61));
    expect(await row()).toMatchObject({ lastFailureCode: 'RC_5XX' });
    apiStatus = 200; await lastRead(noon); await checks.tick(later(14)); expect(listings()).toBe(2);
    await checks.tick(later(16)); expect(listings()).toBe(3);
    // RingCentral refuses the credential during the hourly read: the last read stays, the state says so, and none tries again.
    apiStatus = 401; tokenStatus = 400; await lastRead(noon); await checks.tick(later(61));
    expect(await row()).toMatchObject({ refusedAt: expect.any(Date), refusedCode: 'RC_TOKEN_400' });
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(2);
    await lastRead(noon); asked.length = 0; await checks.tick(later(120)); expect(asked).toEqual([]);
    expect(warnings.join('\n')).not.toMatch(/example\.test|555|fake-token/);
  });

  it('says what RingCentral says under a setup’s step, reading the person once per 5 minutes', async () => {
    const id = await setup();
    expect(await checks.forChecklist(gm, 'setup', id)).toMatchObject({ on: true, reachable: true, byHand: false, number: '(555) 010-0142', lines: { RINGCENTRAL: { verdict: 'MATCHES', state: 'ENABLED', extension: '214' } } });
    asked.length = 0;
    await checks.forChecklist(itUser, 'setup', id); expect(asked).toEqual([]);
    // Check now reads again, and the saved read follows.
    people[0].status = 'Disabled';
    expect((await checks.forChecklist(itUser, 'setup', id, true)).lines.RINGCENTRAL).toMatchObject({ verdict: 'DIFFERS', state: 'DISABLED' });
    // The answer names nobody and carries nothing else RingCentral sent.
    expect(JSON.stringify(await checks.forChecklist(itUser, 'setup', id))).not.toMatch(/Alex|example\.test|0199|Fictional Way/);
    await expect(checks.forChecklist({ id: '', role: Role.DISPATCHER_MANAGER } as User, 'setup', id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(checks.forChecklist(itUser, 'other', id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('finds the user by company email before a number is recorded, and a number moved to another user', async () => {
    const id = await setup({ number: null, extension: null, status: 'IN_PROGRESS' });
    expect((await checks.forChecklist(itUser, 'setup', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', state: 'ENABLED', byEmail: true, extension: '214' });
    await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '(555) 010-0142', "ringCentralExtension" = '214' WHERE id = $1`, [id]);
    // The number is on someone else's user now: the person's own user doesn't have it, so the whole account is read once.
    people[0].numbers = []; people[1].numbers.push('+15550100142');
    expect((await checks.forChecklist(itUser, 'setup', id, true)).lines.RINGCENTRAL).toMatchObject({ state: 'OTHER_EXTENSION', extension: '231' });
    expect(listings()).toBe(1);
    // On nobody: missing is said only after a good full read, and not read in full again at once.
    people[1].numbers = []; await db.query(`UPDATE rc_connections SET "lastReadAt" = NULL, "lastGoodReadAt" = NULL WHERE id = '${HOME}'`);
    expect((await checks.forChecklist(itUser, 'setup', id, true)).lines.RINGCENTRAL).toMatchObject({ state: 'NOT_FOUND', extension: null });
    await checks.forChecklist(itUser, 'setup', id, true);
    expect(listings()).toBe(2);
  });

  it('never says a number is missing when nothing looked for it: after a failed read, or while another instance reads', async () => {
    const id = await setup({ number: '(555) 010-0155' });
    numbersStatus = 503;
    for (let n = 0; n < 2; n++) expect(await checks.forChecklist(itUser, 'setup', id, true)).toMatchObject({ reachable: false, lines: {} });
    // The second didn't ask for the whole account again so soon.
    expect(listings()).toBe(1);
    numbersStatus = 200;
    await db.query(`UPDATE rc_connections SET "lastReadAt" = NULL, "lastFailureCode" = NULL, "readingUntil" = now() + interval '5 minutes' WHERE id = '${HOME}'`);
    expect(await checks.forChecklist(itUser, 'setup', id, true)).toMatchObject({ reachable: false, lines: {} });
    await db.query(`UPDATE rc_connections SET "readingUntil" = NULL WHERE id = '${HOME}'`);
    expect((await checks.forChecklist(itUser, 'setup', id, true)).lines.RINGCENTRAL).toMatchObject({ verdict: 'DIFFERS', state: 'NOT_FOUND' });
  });

  it('checks someone with a number and no company email, as a support asked only for RingCentral', async () => {
    const found = await setup({ email: null }), typo = await setup({ name: 'Robin', email: null, number: '(555) 010-0155' });
    // Only the stored read says whose number it is: before one, nobody knows.
    expect(await checks.forChecklist(itUser, 'setup', found)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT' });
    await read();
    expect(await checks.forChecklist(itUser, 'setup', found)).toMatchObject({ byHand: false, lines: { RINGCENTRAL: { verdict: 'MATCHES' } } });
    // In no account's read, and nothing says whose it would be: by hand, never missing.
    expect(await checks.forChecklist(itUser, 'setup', typo)).toMatchObject({ byHand: true, why: 'NO_ACCOUNT', lines: {} });
    expect(await checks.forChecklist(itUser, 'setup', await setup({ name: 'Drew', email: null, number: null }))).toMatchObject({ on: true, lines: {} });
  });

  it('leave is information only, and coming back expects the user enabled', async () => {
    people[0].status = 'Disabled';
    const memberId = await member('Alex');
    const [leave] = await db.query(`INSERT INTO member_leaves ("memberId","firstDay","backOn",reason,"recordedBy") VALUES ($1,current_date,current_date + 7,'Fictional leave',$2) RETURNING id`, [memberId, admin.id]);
    const says = async (kind: string) => {
      const [{ id }] = await db.query(`INSERT INTO it_leave_requests ("leaveId","memberId","managerId",kind,profile,"dueOn") VALUES ($1,$2,$3,$4,$5,current_date) RETURNING id`,
        [leave.id, memberId, admin.id, kind, JSON.stringify({ displayName: 'Alex Rcread', companyEmail: 'alex.kim@example.test', ringCentralNumber: '(555) 010-0142' })]);
      await db.query(`INSERT INTO it_leave_tasks ("requestId",key,status) VALUES ($1,'RINGCENTRAL','COMPLETED')`, [id]);
      return (await checks.forChecklist(itUser, 'leave', id)).lines.RINGCENTRAL;
    };
    expect(await says('SUSPEND')).toMatchObject({ verdict: 'INFO', state: 'DISABLED', expected: null });
    expect(await says('RESTORE')).toMatchObject({ verdict: 'DIFFERS', state: 'DISABLED', expected: 'ENABLED' });
  });

  it('marks a completed removal whose user is still enabled, unless someone here has the number now', async () => {
    const id = await removal();
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'DIFFERS', state: 'ENABLED', expected: 'DISABLED', extension: '231' });
    // Recorded for someone working here: its user stays enabled for them.
    const jordan = await member('Jordan');
    await db.query(`INSERT INTO existing_member_records ("memberId","addedBy","ringCentralNumber") VALUES ($1,$2,'+1 555 010 0177')`, [jordan, admin.id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', expected: 'ENABLED', keptFor: 'Jordan Rcread', theirs: true });
    // IT gives the number to Jordan's own user: now it matches.
    people[1].numbers = []; people[0] = { ...people[0], email: 'jordan@example.test', numbers: ['+15550100177'] };
    expect((await checks.forChecklist(itUser, 'removal', id, true)).lines.RINGCENTRAL).toMatchObject({ verdict: 'MATCHES', keptFor: 'Jordan Rcread', extension: '214' });
    people[0].numbers = []; people[1].numbers = ['+15550100177']; await read();
    await db.query(`DELETE FROM existing_member_records WHERE "memberId" = $1`, [jordan]);
    // Recorded as the company's own number before they left: it says nothing about them, their user is still to be disabled.
    await db.query(`UPDATE dispatch_members SET status = 'LEFT', "leftAt" = now() WHERE id = (SELECT "memberId" FROM it_removal_requests WHERE id = $1)`, [id]);
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy","createdAt") VALUES ('NUMBER','5550100177',$1,now() - interval '5 days')`, [admin.id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'DIFFERS', expected: 'DISABLED' });
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" = '5550100177'`);
    // Recorded since they left: the open removal that lists the number still comes first, as on the Accounts register.
    await db.query(`INSERT INTO company_mailboxes (kind,"valueKey","createdBy") VALUES ('NUMBER','5550100177',$1)`, [admin.id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'DIFFERS', state: 'ENABLED', expected: 'DISABLED' });
    // A finished removal is history, and the company line stands again.
    await db.query(`UPDATE it_removal_requests SET "completedAt" = now(), "numberOutcome" = 'KEPT' WHERE id = $1`, [id]);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', state: 'ENABLED', companyLine: true });
    await db.query(`DELETE FROM company_mailboxes WHERE "valueKey" = '5550100177'`);
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', state: 'ENABLED' });
  });

  it('a step just saved is judged by a read from after it, never by the one from before IT did the work', async () => {
    const leaver = await removal({ status: 'PENDING' });
    expect((await checks.forChecklist(itUser, 'removal', leaver)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', state: 'ENABLED' });
    // IT disables the user in the Admin Portal, then completes the step; the page asks again by itself, not Check now.
    people[1].status = 'Disabled';
    await db.query(`UPDATE it_removal_tasks SET status = 'COMPLETED', "updatedAt" = clock_timestamp() WHERE "requestId" = $1`, [leaver]);
    expect((await checks.forChecklist(itUser, 'removal', leaver)).lines.RINGCENTRAL).toMatchObject({ verdict: 'MATCHES', state: 'DISABLED' });
    // A new user whose RingCentral email differs, made after the last full read: read again before it is called missing.
    await read();
    people.push({ id: 103, ext: '240', name: 'Robin Gray', email: 'robin.typo@example.test', status: 'Enabled', numbers: ['+15550100163'] });
    const hire = await setup({ name: 'Robin', number: '(555) 010-0163', extension: '240', email: 'robin.gray@example.test' });
    expect((await checks.forChecklist(itUser, 'setup', hire)).lines.RINGCENTRAL).toMatchObject({ verdict: 'MATCHES', extension: '240' });
  });

  it('says whether a leaver’s user is enabled when no number is recorded', async () => {
    const id = await removal({ number: null });
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', state: 'ENABLED', byEmail: true, extension: '231' });
  });

  it('keeps a handed-over number’s user enabled', async () => {
    const id = await removal({ shared: { uses: [], usedBy: [{ kind: 'RINGCENTRAL', value: '+1 (555) 010-0177', users: ['Jordan Vale'] }], handOverToId: '00000000-0000-4000-8000-000000000001', handOverTo: 'Jordan Vale' } });
    expect((await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL).toMatchObject({ verdict: 'INFO', keptFor: 'Jordan Vale', theirs: true });
    // Section 95: only a number of theirs at another company is handed over, so this user should be off.
    await db.query(`UPDATE it_removal_requests SET profile = jsonb_set(profile, '{shared,usedBy,0,value}', '"(555) 010-0199"') WHERE id = $1`, [id]);
    const line = (await checks.forChecklist(itUser, 'removal', id)).lines.RINGCENTRAL;
    expect(line).toMatchObject({ verdict: 'DIFFERS', state: 'ENABLED' });
    expect(line!.keptFor ?? null).toBeNull();
  });

  it('another company’s person is checked by hand, never missing; one with a number in a connected account is checked', async () => {
    const id = await setup({ number: '(555) 010-0155', email: 'alex.kim@lakeside.test' });
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ on: true, byHand: true, lines: {} });
    expect(asked).toEqual([]);
    await read();
    await db.query(`UPDATE it_onboarding_requests SET "assignedRingCentralPhoneNumber" = '(555) 010-0142' WHERE id = $1`, [id]);
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ byHand: false, lines: { RINGCENTRAL: { verdict: 'MATCHES' } } });
  });

  it('shows the last read when RingCentral can’t be reached, and nothing when there is none', async () => {
    const id = await setup();
    apiStatus = 503;
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ on: true, reachable: false, lines: {} });
    apiStatus = 200; await read();
    await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '1 hour'`);
    apiStatus = 503;
    const old = await checks.forChecklist(itUser, 'setup', id);
    expect(old).toMatchObject({ reachable: false, waiting: false, lines: { RINGCENTRAL: { state: 'ENABLED' } } });
    expect(Date.now() - old.checkedAt!.getTime()).toBeGreaterThan(3_500_000);
    hang = true; apiStatus = 200;
    const started = Date.now();
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ reachable: false });
    expect(Date.now() - started).toBeLessThan(8_000);
  }, 20000);

  it('a refused credential pauses the lines and says so', async () => {
    const id = await setup();
    await read(); await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '1 hour'`);
    // The held token stops working and RingCentral refuses a new one.
    apiStatus = 401; tokenStatus = 400;
    expect(await checks.forChecklist(itUser, 'setup', id, true)).toMatchObject({ on: true, byHand: true, why: 'REFUSED', refused: true, mcName: 'Aspen Rcread', refusedAt: expect.any(Date), refusedCode: 'RC_TOKEN_400', lines: {} });
    expect((await row()).refusedAt).toBeInstanceOf(Date);
    asked.length = 0;
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ on: true, byHand: true, why: 'REFUSED', refused: true, refusedAt: expect.any(Date), lines: {} });
    expect(asked).toEqual([]);
  });

  it('allows 60 checks per person per 15 minutes, and none while the checks are off', async () => {
    const id = await setup();
    await checks.forChecklist(itUser, 'setup', id, true);
    await db.query(`UPDATE login_attempts SET attempts = 60`);
    asked.length = 0;
    const refused = await checks.forChecklist(itUser, 'setup', id, true).catch((error: unknown) => error);
    expect((refused as HttpException).getStatus()).toBe(429);
    expect((refused as HttpException).message).toBe('Too many checks. Try again in a few minutes.');
    expect(asked).toEqual([]);
    await switchChecks(false);
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ on: false, lines: {} });
  });

  describe('another MC’s rows in the same tables (section 89, slice 1a)', () => {
    const MC = '6f1d2c3b-0000-4000-8000-000000000089';
    /** The MC's account holds the same user id and number as this one's Alex, disabled, with another number of its own. */
    const mcRows = async (readAt: string) => {
      await db.query(`INSERT INTO rc_directory_users (id, extension, name, email, status, type, "readAt", "connectionId") VALUES ('101','900','Mc User','alex.kim@example.test','Disabled','User',${readAt},$1)`, [MC]);
      await db.query(`INSERT INTO rc_numbers ("numberKey","usageType","userId","readAt","connectionId") VALUES ('5550100142','DirectNumber','101',${readAt},$1), ('5550100100','DirectNumber','101',${readAt},$1)`, [MC]);
      await db.query(`INSERT INTO rc_known (kind,"valueKey",fingerprint,note,"markedBy","connectionId") VALUES ('NOBODY_HERE','5550100100','x','Fictional',$1,$2)`, [admin.id, MC]);
    };
    const held = async () => Promise.all(['rc_directory_users', 'rc_numbers', 'rc_known'].map(async table => (await db.query(`SELECT count(*)::integer AS n FROM ${table} WHERE "connectionId" = $1`, [MC]))[0].n as number));
    afterEach(async () => { await db.query(`DELETE FROM rc_known`); });

    it('a full read, one person’s read and Use these keep to their own account’s rows', async () => {
      // Newer than any read here, so a guard that saw them would keep this account's rows out.
      await mcRows(`now() + interval '1 hour'`);
      expect(await read()).toBe(true);
      expect(await db.query(`SELECT id, status FROM rc_directory_users WHERE "connectionId" = '${HOME}' ORDER BY id`)).toEqual([{ id: '101', status: 'Enabled' }, { id: '102', status: 'Enabled' }]);
      expect(await db.query(`SELECT "numberKey" FROM rc_numbers WHERE "connectionId" = '${HOME}' ORDER BY "numberKey"`)).toEqual([{ numberKey: '5550100142' }, { numberKey: '5550100177' }]);
      const id = await setup();
      expect((await checks.forChecklist(itUser, 'setup', id)).lines.RINGCENTRAL).toMatchObject({ state: 'ENABLED', extension: '214' });
      // Check now saves the one person read again, though the MC's row for the same id is newer.
      people[0].status = 'Disabled';
      expect((await checks.forChecklist(itUser, 'setup', id, true)).lines.RINGCENTRAL).toMatchObject({ state: 'DISABLED', extension: '214' });
      people[0].status = 'Enabled'; await read();
      expect((await db.query(`SELECT count(*)::integer AS n FROM rc_numbers WHERE "connectionId" = '${HOME}' AND "userId" = '101'`))[0].n).toBe(1);
      // By email, with this account's number only.
      const open = await setup({ name: 'Blake', number: null, extension: null, status: 'PENDING' });
      const byEmail = { byEmail: true, state: 'ENABLED', fill: { number: '5550100142', extension: '214', others: [] } };
      expect((await checks.forChecklist(itUser, 'setup', open)).lines.RINGCENTRAL).toMatchObject(byEmail);
      // Also when the MC's user with that email would be listed first.
      await db.query(`UPDATE rc_directory_users SET id = '001', status = 'Enabled' WHERE "connectionId" = '${MC}'`); await db.query(`UPDATE rc_numbers SET "userId" = '001' WHERE "connectionId" = '${MC}'`);
      expect((await checks.forChecklist(itUser, 'setup', open)).lines.RINGCENTRAL).toMatchObject(byEmail);
      expect(await held()).toEqual([1, 2, 1]);
    });

    it('a number only an account that isn’t connected has is not in this one', async () => {
      await mcRows('now()');
      const id = await setup({ number: '(555) 010-0100' });
      expect((await checks.forChecklist(itUser, 'setup', id)).lines.RINGCENTRAL).toMatchObject({ state: 'NOT_FOUND', verdict: 'DIFFERS' });
      // The full read that asked replaced this account's older rows only.
      expect((await row()).lastGoodReadAt).not.toBeNull();
      expect(await held()).toEqual([1, 2, 1]);
    });

    it('one account’s 30 days and its switch leave them; they go once their connection isn’t live with its checks on', async () => {
      const [mc] = await db.query(`INSERT INTO mcs (name, "nameKey") VALUES ('Rcread Carriers', 'rcread carriers') ON CONFLICT ("nameKey") DO UPDATE SET name = EXCLUDED.name RETURNING id`);
      await db.query(`DELETE FROM rc_connections WHERE id = $1`, [MC]);
      await db.query(`INSERT INTO rc_connections (id, "mcId", "clientId", "secretCiphertext", "jwtCiphertext", "jwtExpiresAt", "checksOn", "createdBy") VALUES ($1,$2,'rcread-client','x','x',now(),true,$3)`, [MC, mc.id, admin.id]);
      await read();
      await mcRows('now()');
      await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '60 days' WHERE id = '102' AND "connectionId" = '${HOME}'`);
      await checks.tick();
      expect(await db.query(`SELECT id FROM rc_directory_users WHERE "connectionId" = '${HOME}'`)).toEqual([{ id: '101' }]);
      expect(await held()).toEqual([1, 2, 1]);
      await switchChecks(false);
      expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users WHERE "connectionId" = '${HOME}'`))[0].n).toBe(0);
      expect(await held()).toEqual([1, 2, 1]);
      await checks.tick();
      expect(await held()).toEqual([1, 2, 1]);
      await switchChecks(true); await read();
      await db.query(`UPDATE rc_connections SET "checksOn" = false WHERE id = $1`, [MC]);
      await checks.tick();
      expect(await held()).toEqual([0, 0, 0]);
      expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users WHERE "connectionId" = '${HOME}'`))[0].n).toBe(2);
      await db.query(`DELETE FROM rc_connections WHERE id = $1`, [MC]);
    });
  });

  // Last of the checks: the client holds every call back for a minute after a 429.
  it('keeps and shows the last read when RingCentral asks to wait', async () => {
    const id = await setup();
    await read(); await db.query(`UPDATE rc_directory_users SET "readAt" = now() - interval '1 hour'`);
    apiStatus = 429;
    expect(await checks.forChecklist(itUser, 'setup', id)).toMatchObject({ on: true, reachable: false, waiting: true, lines: { RINGCENTRAL: { state: 'ENABLED' } } });
    expect((await db.query(`SELECT count(*)::integer AS n FROM rc_directory_users`))[0].n).toBe(2);
  });

  it('rolls the read back (only a copy) and forward again', async () => {
    const names = migrationNames(db), previous = names[names.indexOf('RingCentralRead1793900000000') - 1];
    // The connections' own migration, later, refuses while there is one.
    await db.query(`DELETE FROM rc_connections`); await db.query(`INSERT INTO rc_directory_users VALUES ('101','214','Alex Kim','alex.kim@example.test','Enabled','User',now())`);
    await undoTo(db, previous);
    expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations();
    expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
