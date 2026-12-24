// Section 92 slice 4: an administrator's account changes only with your own authenticator code, and administrators are told on Telegram.
import { randomBytes } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { validateEnvironment } from '../src/config/environment';
import { databaseOptions } from '../src/database/options';
import { configureApp } from '../src/common/configure-app';
import { AdministratorChanges } from '../src/modules/auth/administrator-changes';
import { AuthModule } from '../src/modules/auth/auth.module';
import { codeKeys } from '../src/modules/auth/mfa.service';
import { hashPassword } from '../src/modules/auth/password';
import { installSessions } from '../src/modules/auth/session';
import { NotificationsService } from '../src/modules/updates/notifications.service';
import { TelegramClient } from '../src/modules/updates/telegram.client';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { clearTables } from './clear-tables';
import { completeMfa, enrolForTest, ownCode, totpCode } from './mfa-helpers';
import { latestApplied, migrationNames, newestMigration, undoTo } from './migrations';

type Key = 'admin' | 'sam' | 'spare' | 'riley';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Changing an administrator (section 92 slice 4, isolated PostgreSQL database only)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>, agent: ReturnType<typeof request.agent>, secret: string, passwordHash: string;
  const password = randomBytes(24).toString('base64url');
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test',
    CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
    BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  const users: Record<Key, User> = {} as never, sent: { chatId: string; text: string }[] = [];
  const ROLES: [Key, Role, string][] = [['admin', Role.SYSTEM_ADMIN, 'Morgan'], ['sam', Role.SYSTEM_ADMIN, 'Sam'], ['spare', Role.SYSTEM_ADMIN, 'Spare'], ['riley', Role.DISPATCHER_MANAGER, 'Riley']];
  const code = () => ownCode(db, users.admin.id, secret);
  const call = (method: 'post' | 'patch', path: string, body: object) => agent[method](`/api/users${path}`).set(headers).send(body);
  const alerts = () => db.query(`SELECT u."firstName" AS to, d.status, d."failureCode", d."referenceId" FROM notification_deliveries d JOIN users u ON u.id = d."recipientId" WHERE d.kind = 'ADMIN_CHANGED' ORDER BY 1`) as Promise<{ to: string; status: string; failureCode: string | null; referenceId: string }[]>;
  const stored = (key: Key) => db.query('SELECT email, role, status, emergency, "authVersion", "passwordHash" FROM users WHERE id = $1', [users[key].id]).then((rows: object[]) => rows[0]);
  const wrongCodes = async () => (await db.query('SELECT attempts FROM login_attempts WHERE key = $1', [codeKeys(users.admin.id).failures]))[0]?.attempts ?? 0;
  const drew = { firstName: 'Drew', lastName: 'Palmer', email: 'change.drew@example.test', role: Role.SYSTEM_ADMIN };

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a dedicated database ending in _test');
    db = await new DataSource(databaseOptions(env)).initialize();
    await db.runMigrations();
    await clearTables(db, 'TRUNCATE staff_sessions, login_attempts, users CASCADE');
    passwordHash = await hashPassword(password);
    for (const [key, role, firstName] of ROLES) users[key] = await db.getRepository(User).save({ firstName, lastName: 'Example', email: `change.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
    jest.spyOn(TelegramClient.prototype, 'enabled', 'get').mockReturnValue(true);
    jest.spyOn(app.get(TelegramClient, { strict: false }), 'sendMessage').mockImplementation(async (chatId: string, text: string) => { sent.push({ chatId, text }); return null as never; });
  }, 30000);
  beforeEach(async () => {
    await db.query('DELETE FROM notification_deliveries'); await db.query('TRUNCATE login_attempts, staff_security_events');
    await db.query('DELETE FROM users WHERE email = $1', [drew.email]);
    for (const table of ['staff_sessions', 'staff_mfa', 'staff_google_links', 'staff_telegram_links']) await db.query(`DELETE FROM ${table}`);
    for (const [key, role, firstName] of ROLES) await db.query(`UPDATE users SET "firstName" = $2, email = $3, role = $4, status = 'ACTIVE', emergency = $5, "mustChangePassword" = false, "passwordHash" = $6 WHERE id = $1`,
      [users[key].id, firstName, `change.${key}@example.test`, role, key === 'spare', passwordHash]);
    // Telegram: whoever is signed in, and the emergency administrator, who is never told. Sam hasn't connected it.
    for (const [key, chat] of [['admin', '900100'], ['spare', '900300']] as const) await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, 'fictional', now())`, [users[key].id, chat]);
    sent.length = 0; await db.query('DELETE FROM telegram_groups');
    secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.admin.id);
    agent = request.agent(app.getHttpServer());
    await agent.post('/api/auth/login').set(headers).send({ email: users.admin.email, password }).expect(200);
    expect((await completeMfa(agent, headers, db, users.admin.id, secret)).status).toBe(200);
  });
  afterAll(async () => { jest.restoreAllMocks(); if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); });

  // Every route that changes an administrator's account (the sheet's table). before: what it needs in place.
  const sam = () => `/${users.sam.id}`, riley = () => `/${users.riley.id}`;
  const nothing = async () => undefined;
  const CHANGES: [string, 'post' | 'patch', () => string, object, () => Promise<unknown>][] = ([
    ['adding one', 'post', () => '', drew],
    ['their email', 'patch', sam, { email: 'change.sam2@example.test' }],
    ['your own email', 'patch', () => `/${users.admin.id}`, { email: 'change.admin2@example.test' }],
    ['their role', 'patch', sam, { role: Role.IT_SPECIALIST }],
    ['making someone one', 'patch', riley, { role: Role.SYSTEM_ADMIN }],
    ['turning them off', 'patch', sam, { status: 'INACTIVE' }],
    ['turning them on', 'patch', sam, { status: 'ACTIVE' }, () => db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.sam.id])],
    ['the emergency mark', 'patch', sam, { emergency: true }],
    ['their password', 'patch', sam, { generatePassword: true }],
    ['Reset two-step verification', 'post', () => `${sam()}/mfa/reset`, { confirmed: true }, () => enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.sam.id)],
    ['Unlink Google', 'post', () => `${sam()}/google/unlink`, {}, () => db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, 'https://accounts.google.com', 'fictional', 'change.sam@example.test')`, [users.sam.id])],
    ['Sign out everywhere', 'post', () => `${sam()}/sign-out`, { confirmed: true }],
    ['Secure account', 'post', () => `${sam()}/secure`, { keep: {} }],
  ] as [string, 'post' | 'patch', () => string, object, (() => Promise<unknown>)?][]).map(([name, method, path, body, before]) => [name, method, path, body, before ?? nothing]);
  it.each(CHANGES)('needs your code for %s, and tells the administrators', async (_name, method, path, body, before) => {
    await before();
    const was = [await stored('admin'), await stored('sam'), await stored('riley')], people = (await db.query('SELECT count(*)::int AS n FROM users'))[0].n;
    // From a page with no code field: nothing at all is changed, recorded or sent.
    expect((await call(method, path(), body).expect(400)).body).toMatchObject({ reason: 'CODE_NEEDED', message: 'Reload the page: your authenticator code is needed.' });
    expect([await stored('admin'), await stored('sam'), await stored('riley')]).toEqual(was);
    expect((await db.query('SELECT count(*)::int AS n FROM users'))[0].n).toBe(people);
    expect(await db.query('SELECT type FROM staff_security_events')).toEqual([]); expect(await alerts()).toEqual([]);
    const response = await call(method, path(), { ...body, code: await code() });
    expect([200, 201]).toContain(response.status);
    expect(JSON.stringify(response.body)).not.toContain('"code"');
    // Every active everyday administrator, whoever did it included; never the emergency account. One message for one change.
    const told = await alerts();
    expect(told.find(row => row.to === 'Morgan')).toMatchObject({ failureCode: null });
    expect(told.map(row => row.to)).toEqual([...(path() === '' ? ['Drew'] : []), 'Morgan', ...(JSON.stringify(body).match(/SYSTEM_ADMIN/) && path() !== '' ? ['Riley'] : []), ...(/IT_SPECIALIST|INACTIVE|emergency/.test(JSON.stringify(body)) ? [] : ['Sam'])]);
    expect(new Set(told.map(row => row.referenceId)).size).toBe(1);
  }, 20000);

  it('needs no code and tells nobody for a name, for Unlock and for anyone who isn’t an administrator', async () => {
    await call('patch', sam(), { firstName: 'Samuel', lastName: 'Example', email: 'change.sam@example.test', role: Role.SYSTEM_ADMIN, status: 'ACTIVE', emergency: false }).expect(200);
    await db.query(`INSERT INTO login_attempts (key, attempts, "expiresAt") VALUES ($1, 1, now() + interval '9 minutes')`, [codeKeys(users.sam.id).lock]);
    await call('post', `${sam()}/mfa/unlock`, { confirmed: true, codes: true }).expect(200);
    await call('patch', riley(), { email: 'change.riley2@example.test', role: Role.IT_SPECIALIST }).expect(200);
    await call('patch', riley(), { generatePassword: true }).expect(200);
    await call('post', `${riley()}/secure`, { keep: {} }).expect(200);
    await call('post', `${riley()}/sign-out`, { confirmed: true }).expect(200);
    await call('post', '', { ...drew, role: Role.IT_SPECIALIST }).expect(201);
    expect(await alerts()).toEqual([]);
  }, 20000);

  it('sends the message at once, naming nobody, and skips someone who is no longer an everyday administrator', async () => {
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '900200', 'fictional', now())`, [users.sam.id]);
    // IT's group is linked, and hears nothing of it.
    await db.query(`INSERT INTO telegram_groups ("chatId", title, purpose, "linkedBy") VALUES ('-900400', 'Fictional IT', 'IT', $1)`, [users.admin.id]);
    await call('patch', riley(), { role: Role.SYSTEM_ADMIN, code: await code() }).expect(200);
    for (let tries = 0; (await alerts()).some(row => row.status === 'PENDING' || row.status === 'SENDING'); tries++) { if (tries > 60) throw new Error('Never sent'); await new Promise(resolve => setTimeout(resolve, 50)); }
    const text = `An administrator account in UGEM Workspace was just added or changed. If you didn’t expect that, check Security now.\n\n${env.WEB_ORIGIN}/staff-security?view=history`;
    expect(sent.sort((a, b) => a.chatId.localeCompare(b.chatId))).toEqual([{ chatId: '900100', text }, { chatId: '900200', text }]);
    expect((await alerts()).map(({ to, status }) => [to, status])).toEqual([['Morgan', 'SENT'], ['Riley', 'SKIPPED'], ['Sam', 'SENT']]);
    expect(await db.query('SELECT 1 FROM telegram_group_deliveries')).toEqual([]);
    // One still waiting when Sam became the emergency account: checked again when it is sent.
    sent.length = 0;
    await db.query('DELETE FROM notification_deliveries');
    await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status) VALUES ('ADMIN_CHANGED', $1, $1, 'TELEGRAM', 'PENDING')`, [users.sam.id]);
    await db.query('UPDATE users SET emergency = true WHERE id = $1', [users.sam.id]);
    const [{ id }] = await db.query('SELECT id FROM notification_deliveries');
    app.get(NotificationsService, { strict: false }).dispatch([id]);
    for (let tries = 0; (await alerts())[0].status !== 'SKIPPED'; tries++) { if (tries > 60) throw new Error('Never skipped'); await new Promise(resolve => setTimeout(resolve, 50)); }
    expect(await alerts()).toMatchObject([{ failureCode: 'NOT_RECIPIENT' }]); expect(sent).toEqual([]);
  }, 20000);

  it('lets the emergency administrator secure an administrator with its own code: the everyday ones are told, it is not', async () => {
    const own = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.spare.id), spare = request.agent(app.getHttpServer());
    await spare.post('/api/auth/login').set(headers).send({ email: users.spare.email, password }).expect(200);
    expect((await completeMfa(spare, headers, db, users.spare.id, own)).status).toBe(200);
    const secure = (body: object) => spare.post(`/api/users${sam()}/secure`).set(headers).send({ keep: {}, ...body });
    expect((await secure({}).expect(400)).body.reason).toBe('CODE_NEEDED');
    // Someone else's code is no use.
    expect((await secure({ code: await code() }).expect(400)).body.reason).toBe('CODE_WRONG');
    await secure({ code: await ownCode(db, users.spare.id, own) }).expect(200);
    expect((await alerts()).map(row => row.to)).toEqual(['Morgan', 'Sam']);
  }, 20000);

  it('says on both pages whether anyone would be told', async () => {
    const told = async () => [(await agent.get('/api/security').set(headers).expect(200)).body.administratorsTold, ...new Set((await agent.get('/api/users').set(headers).expect(200)).body.map((user: { administratorsTold: boolean }) => user.administratorsTold))];
    expect(await told()).toEqual([true, true]);
    // Telegram off on this server: nothing could be sent.
    const enabled = jest.spyOn(TelegramClient.prototype, 'enabled', 'get').mockReturnValue(false);
    try { expect(await told()).toEqual([false, false]); } finally { enabled.mockReturnValue(true); }
    // The emergency account's Telegram doesn't count, nor one of an administrator who is off.
    await db.query(`DELETE FROM staff_telegram_links WHERE "userId" = $1`, [users.admin.id]);
    expect(await told()).toEqual([false, false]);
    await db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '900200', 'fictional', now())`, [users.sam.id]);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.sam.id]);
    expect(await told()).toEqual([false, false]);
  });

  it('refuses everything else first, so a refused change never uses up a code', async () => {
    const good = await code(), used = async () => (await db.query('SELECT "lastUsedStep" FROM staff_mfa WHERE "userId" = $1', [users.admin.id]))[0].lastUsedStep;
    expect((await call('post', '', { ...drew, email: users.riley.email, code: good }).expect(409)).body.message).toBe('Email is already in use');
    await call('patch', sam(), { email: users.riley.email, code: good }).expect(409);
    await call('patch', `/${users.admin.id}`, { status: 'INACTIVE', code: good }).expect(400);
    await call('patch', `/${users.admin.id}`, { emergency: true, code: good }).expect(400);
    await db.query(`INSERT INTO staff_security_events ("userId", "actorId", type) VALUES ($1, $2, 'USER_PASSWORD_SET')`, [users.sam.id, users.spare.id]);
    await db.query('UPDATE users SET "mustChangePassword" = true WHERE id = $1', [users.sam.id]);
    expect((await call('post', `${sam()}/secure`, { keep: {}, code: good }).expect(409)).body.reason).toBe('PASSWORD_JUST_MADE');
    expect([await used(), await wrongCodes()]).toEqual([null, 0]);
    // The same code still works, once told to go on.
    await call('post', `${sam()}/secure`, { keep: {}, code: good, again: true }).expect(200);
    expect(await alerts()).toHaveLength(2);
  }, 20000);

  it('takes only your own next code: a wrong, used or recovery code is a 400 that changes nothing and counts', async () => {
    const before = await stored('sam'), change = (typed: string) => call('patch', sam(), { role: Role.IT_SPECIALIST, code: typed });
    const refused = { reason: 'CODE_WRONG', message: 'That code didn’t work. Wait for the next one in your app, then enter it.' };
    // Theirs isn't yours.
    const theirs = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.sam.id);
    expect((await change(totpCode(theirs)).expect(400)).body).toMatchObject(refused);
    expect(await wrongCodes()).toBe(1);
    // Not six digits, so never tried: a recovery code isn't used up.
    await db.query(`INSERT INTO staff_mfa_recovery_codes ("userId", "codeHash") VALUES ($1, 'fictional')`, [users.admin.id]);
    expect((await change('ABCDE-23456').expect(400)).body.message).toEqual(['Enter the 6-digit code from your own authenticator app.']);
    expect(await db.query('SELECT "usedAt" FROM staff_mfa_recovery_codes WHERE "userId" = $1', [users.admin.id])).toEqual([{ usedAt: null }]);
    expect(await stored('sam')).toEqual(before); expect(await alerts()).toEqual([]);
    const good = await code();
    await change(good).expect(200);
    expect(await wrongCodes()).toBe(0);
    expect((await call('patch', sam(), { role: Role.SYSTEM_ADMIN, code: good }).expect(400)).body).toMatchObject(refused);
    // You are still signed in.
    await agent.get('/api/auth/me').set(headers).expect(200);
  }, 20000);

  it('locks your codes after 6 wrong ones, saying until when, and refuses a right one meanwhile', async () => {
    const before = await stored('sam'), change = (typed: string) => call('post', `${sam()}/sign-out`, { confirmed: true, code: typed });
    const wrong = (await code()) === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await change(wrong).expect(400);
    const { body } = await change(wrong).expect(429);
    expect(body).toMatchObject({ reason: 'CODES_USED_UP', title: 'Too many incorrect codes', message: 'Try again later. Nothing was changed.' });
    const wait = Date.parse(body.since) - Date.now();
    expect(wait).toBeGreaterThan(14 * 60_000); expect(wait).toBeLessThan(15 * 60_000 + 5000); // the database has its own clock
    expect((await change(await code()).expect(429)).body.since).toBe(body.since);
    expect(await stored('sam')).toEqual(before);
    expect(await db.query('SELECT "userId", type FROM staff_security_events')).toEqual([{ userId: users.admin.id, type: 'MFA_LOCKED_OUT' }]);
    // The rest of the page still works.
    await call('patch', riley(), { firstName: 'Rileigh' }).expect(200);
  }, 20000);

  it('checks again after the code: what changed meanwhile is refused, and so is someone signed out while the code was checked', async () => {
    const asRead = await db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: users.admin.id }).getOneOrFail();
    const changes = app.get(AdministratorChanges); let runs = 0;
    const twice = (second: () => Promise<unknown>) => async (manager: { query: DataSource['query'] }) => {
      if (++runs % 2 === 0) await second();
      await manager.query(`UPDATE users SET "lastName" = 'Changed' WHERE id = $1`, [users.sam.id]);
      return { result: true, administrator: users.sam.id };
    };
    await expect(changes.run(asRead, await code(), twice(async () => { throw new Error('Taken meanwhile'); }))).rejects.toThrow('Taken meanwhile');
    expect(runs).toBe(2);
    // Between the two runs no lock is held, so another administrator can sign them out: the second never starts.
    runs = 0;
    const mfa = jest.spyOn((changes as unknown as { mfa: { checkAdministratorCode: () => Promise<void> } }).mfa, 'checkAdministratorCode').mockImplementation(async () => { await db.query('UPDATE users SET "authVersion" = "authVersion" + 1 WHERE id = $1', [users.admin.id]); });
    try { await expect(changes.run(asRead, '000000', twice(async () => undefined))).rejects.toMatchObject({ status: 401, message: 'Your sign-in expired. Sign in again.' }); } finally { mfa.mockRestore(); }
    expect(runs).toBe(1);
    expect(await db.query('SELECT "lastName" FROM users WHERE id = $1', [users.sam.id])).toEqual([{ lastName: 'Example' }]); expect(await alerts()).toEqual([]);
  });

  it('refuses to roll back while such a message is recorded, then rolls back and forward again', async () => {
    const name = 'AdministratorChanged1793960000000', names = migrationNames(db), previous = names[names.indexOf(name) - 1];
    await db.query(`INSERT INTO notification_deliveries (kind, "recipientId", "referenceId", channel, status) VALUES ('ADMIN_CHANGED', $1, $1, 'TELEGRAM', 'SENT')`, [users.admin.id]);
    await undoTo(db, name); await expect(db.undoLastMigration()).rejects.toThrow('Refusing to roll back');
    // undoTo clears what a suite left; undoing it alone, as above, never does.
    await undoTo(db, previous); expect(await latestApplied(db)).toBe(previous);
    await db.runMigrations(); expect(await latestApplied(db)).toBe(newestMigration(db));
  });
});
