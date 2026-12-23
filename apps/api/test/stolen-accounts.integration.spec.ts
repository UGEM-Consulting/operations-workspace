// Section 92 slice 1: Secure account closes every way into an account, Sign out everywhere, the one function for passwords an
// administrator makes, and the marker that ends the limit on the address where wrong passwords were typed.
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
import { attemptKey, lockKey } from '../src/modules/auth/attempts';
import { AuthModule } from '../src/modules/auth/auth.module';
import { MfaService, codeKeys } from '../src/modules/auth/mfa.service';
import { installSessions } from '../src/modules/auth/session';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';
import { Role, User, UserStatus } from '../src/modules/users/user.entity';
import { completeMfa, enrolForTest, totpCode } from './mfa-helpers';

type Agent = ReturnType<typeof request.agent>;
type Key = 'admin' | 'admin2' | 'riley';
const integration = process.env.TEST_DATABASE_URL ? describe : describe.skip;
integration('Stolen accounts (section 92, isolated PostgreSQL database only)', () => {
  let app: INestApplication, db: DataSource, closeSessions: () => Promise<void>;
  const password = randomBytes(24).toString('base64url');
  const env = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/operations_m2_test',
    CORS_ORIGINS: 'http://localhost:3000', WEB_ORIGIN: 'http://localhost:3000', SESSION_SECRET: randomBytes(32).toString('hex'),
    BFF_SHARED_SECRET: randomBytes(32).toString('hex'), SESSION_TTL_SECONDS: 3600, MFA_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
  const headers = { 'x-workspace-key': env.BFF_SHARED_SECRET, origin: env.WEB_ORIGIN, 'x-csrf-protection': '1' };
  const users: Record<Key, User> = {} as never, agents: Record<'admin' | 'admin2', Agent> = {} as never;
  let passwordHash: string;
  const agent = () => request.agent(app.getHttpServer());
  const login = (client: Agent, typed = password, ip = '198.51.100.7') => client.post('/api/auth/login').set({ ...headers, 'x-client-ip': ip }).send({ email: users.riley.email, password: typed });
  const secure = (body: object, by: 'admin' | 'admin2' = 'admin', id = users.riley.id) => agents[by].post(`/api/users/${id}/secure`).set(headers).send(body);
  const signOut = (id = users.riley.id) => agents.admin.post(`/api/users/${id}/sign-out`).set(headers).send({ confirmed: true });
  const waysIn = async () => (await agents.admin.get(`/api/users/${users.riley.id}/ways-in`).set(headers).expect(200)).body as { google: string | null; telegram: string | null; twoStep: string | null; signature: boolean; changes: { type: string; at: string }[] };
  const events = () => db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1 AND type = ANY($2) ORDER BY "createdAt"`, [users.riley.id, ['ACCOUNT_SECURED', 'SIGNED_OUT_EVERYWHERE', 'USER_PASSWORD_SET']]);
  const count = async (table: string, extra = '') => (await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE "userId" = $1 ${extra}`, [users.riley.id]))[0].n as number;
  const sessions = async () => (await db.query(`SELECT count(*)::int AS n FROM staff_sessions WHERE sess->>'userId' = $1 OR sess->'mfaPending'->>'userId' = $1`, [users.riley.id]))[0].n as number;

  // Every table that can let someone in as a person or keep reaching them, and how the tests fill it. A new staff_ table must be
  // named here or in NOT_A_WAY_IN, or the first test fails: that is when to teach Secure account about it.
  const id = () => users.riley.id;
  const WAYS_IN: Record<string, () => Promise<unknown>> = {
    staff_sessions: () => login(agent()).expect(200),
    staff_trusted_devices: () => db.query(`INSERT INTO staff_trusted_devices ("userId", "tokenHash", "authVersion", label, "expiresAt") SELECT id, md5(random()::text) || md5(random()::text), "authVersion", 'Chrome on Windows', now() + interval '9 days' FROM users WHERE id = $1`, [id()]),
    staff_google_links: () => db.query(`INSERT INTO staff_google_links ("userId", issuer, subject, email) VALUES ($1, 'https://accounts.google.com', $2, 'secure.riley@example.test')`, [id(), randomBytes(8).toString('hex')]),
    staff_telegram_links: () => db.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, $2, 'fictional', now())`, [id(), String(Date.now())]),
    staff_telegram_link_tokens: () => db.query(`INSERT INTO staff_telegram_link_tokens ("userId", "tokenHash", "expiresAt") VALUES ($1, $2, now() + interval '30 minutes')`, [id(), randomBytes(32).toString('hex')]),
    staff_mfa: () => enrolForTest(db, env.MFA_ENCRYPTION_KEY!, id()),
    staff_mfa_recovery_codes: () => db.query(`INSERT INTO staff_mfa_recovery_codes ("userId", "codeHash") VALUES ($1, 'fictional')`, [id()]),
    staff_mfa_email_codes: () => db.query(`INSERT INTO staff_mfa_email_codes ("userId", purpose, "codeHash", "sentAt", "expiresAt") VALUES ($1, 'login', $2, now(), now() + interval '10 minutes')`, [id(), 'a'.repeat(64)]),
    staff_saved_signatures: () => db.query(`INSERT INTO staff_saved_signatures ("userId", "typedName", "signatureImage", "signatureMethod") VALUES ($1, 'Riley Example', '\\x00', 'DRAWN')`, [id()]),
  };
  const NOT_A_WAY_IN = ['staff_security_events', 'staff_security_settings', 'staff_view_access'];
  const left = async () => {
    const found: string[] = [];
    for (const table of Object.keys(WAYS_IN)) if (table === 'staff_sessions' ? await sessions() : await count(table)) found.push(table);
    return found.sort();
  };

  beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a dedicated database ending in _test');
    db = await new DataSource(databaseOptions(env)).initialize();
    await db.runMigrations();
    await db.query('TRUNCATE staff_sessions, login_attempts, users CASCADE');
    passwordHash = await hashPassword(password);
    for (const [key, role, firstName] of [['admin', Role.SYSTEM_ADMIN, 'Morgan'], ['admin2', Role.SYSTEM_ADMIN, 'Sam'], ['riley', Role.DISPATCHER_MANAGER, 'Riley']] as const)
      users[key] = await db.getRepository(User).save({ firstName, lastName: 'Example', email: `secure.${key}@example.test`, role, status: UserStatus.ACTIVE, passwordHash });
    const module = await Test.createTestingModule({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => env] }), TypeOrmModule.forRoot(databaseOptions(env)), AuthModule] }).compile();
    app = module.createNestApplication();
    closeSessions = installSessions(app, env);
    configureApp(app, env.CORS_ORIGINS);
    await app.init();
    for (const key of ['admin', 'admin2'] as const) {
      const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users[key].id);
      agents[key] = agent();
      await agents[key].post('/api/auth/login').set(headers).send({ email: users[key].email, password }).expect(200);
      expect((await completeMfa(agents[key], headers, db, users[key].id, secret)).status).toBe(200);
    }
  }, 30000);
  beforeEach(async () => {
    await db.query('TRUNCATE login_attempts, staff_security_events');
    for (const table of ['staff_trusted_devices', 'staff_google_links', 'staff_telegram_links', 'staff_telegram_link_tokens', 'staff_mfa', 'staff_mfa_recovery_codes', 'staff_mfa_email_codes', 'staff_saved_signatures'])
      await db.query(`DELETE FROM ${table} WHERE "userId" = $1`, [users.riley.id]);
    await db.query(`DELETE FROM staff_sessions WHERE sess->>'userId' = $1 OR sess->'mfaPending'->>'userId' = $1`, [users.riley.id]);
    await db.query(`UPDATE users SET status = 'ACTIVE', "mustChangePassword" = false, "passwordHash" = $2 WHERE id = $1`, [users.riley.id, passwordHash]);
  });
  afterAll(async () => { if (closeSessions) await closeSessions(); if (app) await app.close(); if (db?.isInitialized) await db.destroy(); });

  it('closes every way in: nothing given to the account before survives', async () => {
    const tables: { name: string }[] = await db.query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'staff\\_%'`);
    expect(tables.map(table => table.name).sort()).toEqual([...Object.keys(WAYS_IN), ...NOT_A_WAY_IN].sort());
    for (const add of Object.values(WAYS_IN)) await add();
    expect(await left()).toEqual(Object.keys(WAYS_IN).sort());
    await lockKey(db, codeKeys(users.riley.id).lock, 900);
    const { body } = await secure({ keep: {} }).expect(200);
    expect(await left()).toEqual([]);
    expect(body).toEqual({ generatedPassword: expect.stringMatching(/^(\w{4}-){3}\w{4}$/), email: users.riley.email, done: { devices: 1, google: true, telegram: true, twoStep: true, signature: true } });
    // The old password stops; the new one works at once, whatever was locked, and must be replaced.
    await login(agent()).expect(401);
    expect((await login(agent(), body.generatedPassword).expect(200)).body.stage).toBe('password');
    // One row, with what was closed and nothing else.
    const recorded = await db.query(`SELECT type, "actorId", metadata FROM staff_security_events WHERE "userId" = $1`, [users.riley.id]);
    expect(recorded).toEqual([{ type: 'ACCOUNT_SECURED', actorId: users.admin.id, metadata: { devices: 1, google: true, telegram: true, twoStep: true, signature: true } }]);
  }, 20000);

  it('keeps only what the dialog showed: anything linked or changed since goes too', async () => {
    for (const table of ['staff_google_links', 'staff_telegram_links', 'staff_mfa', 'staff_mfa_recovery_codes']) await WAYS_IN[table]();
    const shown = await waysIn();
    const keep = { google: shown.google, telegram: shown.telegram, twoStep: shown.twoStep };
    expect((await secure({ keep }).expect(200)).body.done).toEqual({ devices: 0, google: false, telegram: false, twoStep: false, signature: false });
    expect(await left()).toEqual(['staff_google_links', 'staff_mfa', 'staff_mfa_recovery_codes', 'staff_telegram_links']);
    // Someone in their session makes new recovery codes, and links Google and Telegram again, after the dialog was read.
    await db.query(`INSERT INTO staff_security_events ("userId", type) VALUES ($1, 'MFA_RECOVERY_CODES_REGENERATED')`, [users.riley.id]);
    await db.query(`UPDATE staff_google_links SET "linkedAt" = now() + interval '1 second' WHERE "userId" = $1`, [users.riley.id]);
    await db.query(`UPDATE staff_telegram_links SET "linkedAt" = now() + interval '1 second' WHERE "userId" = $1`, [users.riley.id]);
    expect((await secure({ keep }).expect(200)).body.done).toMatchObject({ google: true, telegram: true, twoStep: true });
    expect(await left()).toEqual([]);
    // Not there when the dialog opened, so never named as kept.
    await WAYS_IN.staff_mfa();
    expect((await secure({ keep: {} }).expect(200)).body.done.twoStep).toBe(true);
  }, 20000);

  it('drops a new authenticator waiting for its first code even when two-step verification is kept', async () => {
    await WAYS_IN.staff_mfa();
    await db.query(`UPDATE staff_mfa SET "pendingSecretCiphertext" = 'fictional', "pendingCreatedAt" = now() WHERE "userId" = $1`, [users.riley.id]);
    await secure({ keep: { twoStep: (await waysIn()).twoStep } }).expect(200);
    expect(await db.query(`SELECT "pendingSecretCiphertext" AS pending FROM staff_mfa WHERE "userId" = $1`, [users.riley.id])).toEqual([{ pending: null }]);
  });

  it('refuses new recovery codes from a request that began before the account was secured', async () => {
    const secret = await enrolForTest(db, env.MFA_ENCRYPTION_KEY!, users.riley.id);
    await WAYS_IN.staff_mfa_recovery_codes();
    const before = await db.getRepository(User).createQueryBuilder('user').addSelect('user.authVersion').where('user.id = :id', { id: users.riley.id }).getOneOrFail();
    await secure({ keep: { twoStep: (await waysIn()).twoStep } }).expect(200);
    await expect(app.get(MfaService).regenerateRecoveryCodes(before, totpCode(secret))).rejects.toMatchObject({ status: 401 });
    expect(await db.query(`SELECT "codeHash" FROM staff_mfa_recovery_codes WHERE "userId" = $1`, [users.riley.id])).toEqual([{ codeHash: 'fictional' }]);
  }, 20000);

  it('shows kinds and times of the last 7 days only, from the person’s own events', async () => {
    await WAYS_IN.staff_telegram_links();
    await db.query(`INSERT INTO staff_security_events ("userId", type, "createdAt") VALUES ($1, 'GOOGLE_LINKED', now() - interval '6 days'), ($1, 'MFA_ENROLLED', now() - interval '8 days'), ($1, 'PASSWORD_CHANGED', now())`, [users.riley.id]);
    // More than the page's latest 100 by someone else.
    await db.query(`INSERT INTO staff_security_events ("userId", type) SELECT $1, 'USER_NAME_CHANGED' FROM generate_series(1, 120)`, [users.admin2.id]);
    const shown = await waysIn();
    expect(shown.changes.map(change => change.type)).toEqual(['TELEGRAM_CONNECTED', 'GOOGLE_LINKED']);
    expect(JSON.stringify(shown)).not.toMatch(/fictional|example\.test/);
    expect(shown).toMatchObject({ google: null, twoStep: null, signature: false });
  });

  it('refuses your own account, an account that is off, a missing body, and anyone but an administrator', async () => {
    expect((await secure({ keep: {} }, 'admin', users.admin.id).expect(400)).body.message).toBe('Use Account security for your own account.');
    await signOut(users.admin.id).expect(400);
    await agents.admin.get(`/api/users/${users.admin.id}/ways-in`).set(headers).expect(400);
    await secure({}).expect(400);
    await secure({ keep: { google: 'yes' } }).expect(400);
    await agents.admin.post(`/api/users/${users.riley.id}/sign-out`).set(headers).send({}).expect(400);
    const riley = agent();
    await login(riley).expect(200);
    for (const path of ['secure', 'sign-out']) await riley.post(`/api/users/${users.admin.id}/${path}`).set(headers).send({ keep: {}, confirmed: true }).expect(403);
    await riley.get(`/api/users/${users.admin.id}/ways-in`).set(headers).expect(403);
    await db.query(`UPDATE users SET status = 'INACTIVE' WHERE id = $1`, [users.riley.id]);
    for (const refused of [() => secure({ keep: {} }), () => signOut()]) expect((await refused().expect(409)).body).toMatchObject({ reason: 'ACCOUNT_OFF' });
    // Refused whole: nothing changed or recorded.
    expect(await db.query(`SELECT "passwordHash", "mustChangePassword" FROM users WHERE id = $1`, [users.riley.id])).toEqual([{ passwordHash, mustChangePassword: false }]);
    expect(await events()).toEqual([]);
  });

  it('won’t silently replace a password another administrator just made, on either page', async () => {
    const reset = (by: 'admin' | 'admin2', body = {}) => agents[by].patch(`/api/users/${users.riley.id}`).set(headers).send({ generatePassword: true, ...body });
    const { generatedPassword } = (await secure({ keep: {} }, 'admin2').expect(200)).body;
    const refused = (await secure({ keep: {} }).expect(409)).body;
    expect(refused).toMatchObject({ reason: 'PASSWORD_JUST_MADE', title: 'Sam Example made a new password', since: expect.any(String), message: 'Ask Sam for it. If you go on, that password stops working.' });
    expect((await reset('admin').expect(409)).body.reason).toBe('PASSWORD_JUST_MADE');
    const [{ hash }] = await db.query(`SELECT "passwordHash" AS hash FROM users WHERE id = $1`, [users.riley.id]);
    expect(await verifyPassword(hash, generatedPassword)).toBe(true);
    // The one who made it may go on (a lost answer), and so may anyone who says so.
    await secure({ keep: {} }, 'admin2').expect(200);
    await reset('admin', { again: true }).expect(200);
    await reset('admin2').expect(409);
    await secure({ keep: {}, again: true }, 'admin2').expect(200);
    // Free again once the person replaced it, or after 10 minutes.
    await db.query(`UPDATE users SET "mustChangePassword" = false WHERE id = $1`, [users.riley.id]);
    await secure({ keep: {} }).expect(200);
    await db.query(`UPDATE staff_security_events SET "createdAt" = now() - interval '11 minutes' WHERE "userId" = $1`, [users.riley.id]);
    await secure({ keep: {} }, 'admin2').expect(200);
  }, 30000);

  it('ends the limits where wrong passwords were typed, without keeping an address, for every new password', async () => {
    const wrong = 'not-the-password-here', ip = '198.51.100.20', other = 'nobody.here@example.test';
    const makes: (() => Promise<string>)[] = [
      async () => (await secure({ keep: {} }).expect(200)).body.generatedPassword as string,
      async () => (await agents.admin.patch(`/api/users/${users.riley.id}`).set(headers).send({ generatePassword: true }).expect(200)).body.generatedPassword as string];
    for (const make of makes) {
      await db.query('DELETE FROM login_attempts');
      for (let i = 0; i < 10; i++) await login(agent(), wrong, ip).expect(401);
      for (let i = 0; i < 10; i++) await login(agent(), wrong, '198.51.100.21').expect(401);
      await login(agent(), password, ip).expect(429);
      const made = await make();
      await login(agent(), made, ip).expect(200);
      // Counting starts again from none, and refuses as before.
      for (let i = 0; i < 10; i++) await login(agent(), wrong, ip).expect(401);
      await login(agent(), made, ip).expect(429);
      expect(JSON.stringify(await db.query('SELECT key FROM login_attempts'))).not.toMatch(/198\.51|riley/);
    }
    // An email nobody has is counted as always, its marker or not.
    expect(await db.query('SELECT 1 FROM login_attempts WHERE key = $1', [attemptKey('login-email-marker', other)])).toEqual([]);
  }, 60000);

  it('signs out everywhere, devices and unused connect links included, and keeps the rest', async () => {
    const riley = agent();
    await login(riley).expect(200);
    for (const table of ['staff_google_links', 'staff_telegram_links', 'staff_telegram_link_tokens', 'staff_trusted_devices', 'staff_trusted_devices', 'staff_saved_signatures']) await WAYS_IN[table]();
    expect((await signOut().expect(200)).body).toEqual({ devices: 2 });
    await riley.get('/api/auth/me').set(headers).expect(401);
    expect(await left()).toEqual(['staff_google_links', 'staff_saved_signatures', 'staff_telegram_links']);
    await login(agent()).expect(200);
    expect(await events()).toEqual([{ type: 'SIGNED_OUT_EVERYWHERE', actorId: users.admin.id, metadata: { devices: 2 } }]);
  });

  it('waits for the bot when someone opens the connect link at that moment, then removes what it connected', async () => {
    await WAYS_IN.staff_telegram_link_tokens();
    const bot = db.createQueryRunner();
    await bot.connect(); await bot.startTransaction();
    try {
      await bot.query(`UPDATE staff_telegram_link_tokens SET "consumedAt" = now() WHERE "userId" = $1`, [users.riley.id]);
      const securing = secure({ keep: {} }).then(response => response);
      await new Promise(resolve => setTimeout(resolve, 600));
      await bot.query(`INSERT INTO staff_telegram_links ("userId", "chatId", username, "linkedAt") VALUES ($1, '77', 'fictional', now())`, [users.riley.id]);
      await bot.commitTransaction();
      const { status, body } = await securing;
      expect([status, body.done.telegram]).toEqual([200, true]);
    } finally { if (bot.isTransactionActive) await bot.rollbackTransaction(); await bot.release(); }
    expect(await count('staff_telegram_links')).toBe(0);
  }, 20000);
});
